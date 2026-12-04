import net from 'node:net';
import { saveLive } from './live.js';

// Receptor para la pulsera del equipo (sketch_PPG_v2.ino).
//
// El ESP32 abre una conexión TCP al computador (serverIP:serverPort, por defecto 5000)
// y cada 1 s envía una línea de texto como esta:
//   BPM:72.50,RMSSD:41.20,RMSSD_BASAL:45.00,CAMBIO:-8.44,ESTADO:VERDE,EDA:812.30,...,SESION:1
// Por la misma conexión acepta comandos: "CALIBRAR" (recalibrar) y "NUEVO" (nuevo sujeto).
//
// La pulsera se identifica por el campo ID si lo envía, o si no por su dirección IP.
// En la app, el docente asigna cada pulsera detectada a un estudiante.

export const DEFAULT_TCP_PORT = 5000;
export const TCP_PREFIX = 'tcp:';
const SILENCE_TIMEOUT_MS = 15_000;   // sin mensajes en 15 s = conexión perdida
const DETECTED_TTL_MS = 5 * 60_000;
export const COMMANDS = ['CALIBRAR', 'NUEVO'];

const LEVEL = { AMARILLO: 'yellow', ROJO: 'red' };

export function parseLine(line) {
  const fields = {};
  for (const part of line.trim().split(',')) {
    const i = part.indexOf(':');
    if (i > 0) fields[part.slice(0, i).trim().toUpperCase()] = part.slice(i + 1).trim();
  }
  return fields;
}

const num = (v) => (v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const positive = (v) => { const n = num(v); return n !== null && n > 0 ? n : null; };

function summarize(f) {
  return {
    estado: f.ESTADO ?? null,
    bpm: positive(f.BPM),
    rmssd: positive(f.RMSSD),
    eda: positive(f.EDA),
    calidad: num(f.CALIDAD),
    estres: num(f.ESTRES),
    estres_rmssd: num(f.ESTRES_RMSSD),
    estres_eda: num(f.ESTRES_EDA),
    cambio_rmssd: num(f.CAMBIO),
    rmssd_basal: positive(f.RMSSD_BASAL),
    eda_basal: positive(f.EDA_BASAL),
    calib_pares: num(f.CALIB_PARES),
    sesion: num(f.SESION),
  };
}

export function createTcpHub(db, { port = DEFAULT_TCP_PORT, host } = {}) {
  const connections = new Map(); // id -> socket
  const detected = new Map();    // id -> { id, ip, last_seen, values }

  const findDevice = db.prepare(`
    SELECT d.id, d.student_id, d.info, s.room_id
    FROM devices d JOIN students s ON s.id = d.student_id WHERE d.serial = ?`);
  const openAlert = db.prepare(
    'SELECT id, level FROM alerts WHERE student_id = ? AND ended_at IS NULL ORDER BY started_at DESC LIMIT 1');

  function updateAlerts(device, estado) {
    const level = LEVEL[estado];
    const open = openAlert.get(device.student_id);
    const now = new Date().toISOString();
    if (level && !open) {
      db.prepare('INSERT INTO alerts (student_id, room_id, level, started_at) VALUES (?, ?, ?, ?)')
        .run(device.student_id, device.room_id, level, now);
    } else if (level === 'red' && open?.level === 'yellow') {
      db.prepare("UPDATE alerts SET level = 'red' WHERE id = ?").run(open.id); // escaló
    } else if (!level && open && estado) {
      db.prepare('UPDATE alerts SET ended_at = ? WHERE id = ?').run(now, open.id);
    }
  }

  // Cuando la pulsera termina una calibración (SESION aumenta) se guarda como baseline del estudiante.
  function maybeSaveBaseline(device, values, previous) {
    if (!values.rmssd_basal || values.sesion === null) return;
    if (previous && previous.sesion === values.sesion && previous.rmssd_basal === values.rmssd_basal) return;
    const hr = db.prepare(`
      SELECT AVG(hr) AS hr FROM readings
      WHERE student_id = ? AND hr IS NOT NULL AND ts >= strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-3 minutes')`)
      .get(device.student_id).hr ?? values.bpm;
    if (!hr) return;
    db.transaction(() => {
      db.prepare('UPDATE baselines SET active = 0 WHERE student_id = ?').run(device.student_id);
      db.prepare('INSERT INTO baselines (student_id, hr_mean, rmssd_mean, eda_mean) VALUES (?, ?, ?, ?)')
        .run(device.student_id, Math.round(hr * 10) / 10, values.rmssd_basal, values.eda_basal);
    })();
  }

  function handleLine(socket, line) {
    const f = parseLine(line);
    if (f.ESTADO === undefined && f.BPM === undefined) return;
    const id = f.ID || `ip:${socket.ip}`;
    const values = summarize(f);
    socket.deviceId = id;
    connections.set(id, socket);
    detected.set(id, { id, ip: socket.ip, last_seen: Date.now(), values });

    const device = findDevice.get(TCP_PREFIX + id);
    if (!device) return; // aún no asignada a un estudiante

    const previous = device.info ? JSON.parse(device.info) : null;
    const reading = { hr: values.bpm, rmssd: values.rmssd, eda: values.eda };
    if (reading.hr !== null || reading.rmssd !== null || reading.eda !== null) {
      saveLive(db, { studentId: device.student_id, deviceId: device.id },
        { readings: [{ ts: new Date().toISOString(), ...reading }], battery: null });
    }
    db.prepare('UPDATE devices SET state = ?, info = ?, last_seen_at = ? WHERE id = ?')
      .run(values.estado, JSON.stringify(values), new Date().toISOString(), device.id);
    updateAlerts(device, values.estado);
    maybeSaveBaseline(device, values, previous);
  }

  // Al perder la conexión, se cierran las alertas abiertas (ya no hay datos para sostenerlas).
  function handleClose(socket) {
    if (!socket.deviceId || connections.get(socket.deviceId) !== socket) return;
    connections.delete(socket.deviceId);
    const device = findDevice.get(TCP_PREFIX + socket.deviceId);
    if (device) {
      db.prepare(`UPDATE alerts SET ended_at = ?, notes = COALESCE(notes, 'Pulsera desconectada')
                  WHERE student_id = ? AND ended_at IS NULL`).run(new Date().toISOString(), device.student_id);
    }
  }

  const server = net.createServer((socket) => {
    socket.ip = (socket.remoteAddress ?? '').replace(/^::ffff:/, '');
    socket.setEncoding('utf8');
    socket.setTimeout(SILENCE_TIMEOUT_MS, () => socket.destroy());
    let buffer = '';
    socket.on('data', (chunk) => {
      buffer += chunk;
      if (buffer.length > 64_000) buffer = ''; // protección: nunca debería llegar una línea tan larga
      let nl;
      while ((nl = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, nl);
        buffer = buffer.slice(nl + 1);
        try { handleLine(socket, line); } catch (err) { console.error('Pulsera TCP:', err.message); }
      }
    });
    socket.on('close', () => handleClose(socket));
    socket.on('error', () => {});
  });

  return {
    // Resuelve con el puerto en uso (útil con port 0 en los tests).
    start() {
      // Alertas que quedaron abiertas si el servidor se cerró mientras una pulsera enviaba.
      db.prepare(`UPDATE alerts SET ended_at = ?, notes = COALESCE(notes, 'Servidor reiniciado')
                  WHERE ended_at IS NULL AND student_id IN (SELECT student_id FROM devices WHERE serial LIKE 'tcp:%')`)
        .run(new Date().toISOString());
      return new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, host, () => resolve(server.address().port));
      });
    },
    stop() {
      for (const s of connections.values()) s.destroy();
      return new Promise((resolve) => server.close(() => resolve()));
    },
    list() {
      const now = Date.now();
      return [...detected.values()]
        .filter((d) => now - d.last_seen < DETECTED_TTL_MS)
        .map((d) => ({ ...d, connected: connections.has(d.id) }));
    },
    isConnected: (id) => connections.has(id),
    send(id, command) {
      const socket = connections.get(id);
      if (!socket) return false;
      socket.write(`${command}\n`);
      return true;
    },
  };
}
