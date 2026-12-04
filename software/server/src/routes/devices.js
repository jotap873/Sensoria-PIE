import crypto from 'node:crypto';
import os from 'node:os';
import { Router } from 'express';
import { parseLivePayload, saveLive } from '../live.js';
import { COMMANDS, TCP_PREFIX } from '../tcp.js';

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

// Pulsera asignada a un estudiante y mediciones en vivo reenviadas por Bluetooth.
// Montado en /api/students/:id (requiere sesión de docente).
export function studentDeviceRoutes(db, hub) {
  const r = Router({ mergeParams: true });

  const ownStudent = db.prepare(`
    SELECT s.id FROM students s JOIN room_teachers rt ON rt.room_id = s.room_id
    WHERE s.id = ? AND rt.teacher_id = ?`);
  const deviceRow = db.prepare(
    'SELECT id, serial, transport, battery_pct, last_seen_at, state, info, token_hash IS NOT NULL AS has_token FROM devices WHERE student_id = ?');
  const deviceOf = (studentId) => describeDevice(deviceRow.get(studentId), hub);

  r.use(['/device', '/readings/live', '/readings/latest'], (req, res, next) => {
    if (!ownStudent.get(req.params.id, req.teacher.id)) {
      return res.status(404).json({ error: 'Estudiante no encontrado' });
    }
    next();
  });

  r.get('/device', (req, res) => res.json(deviceOf(req.params.id)));

  // Asigna una pulsera al estudiante (reemplaza la anterior).
  //   transport 'tcp'  -> pulsera del equipo detectada en el puerto 5000 (serial = su ID)
  //   transport 'wifi' -> se genera un token para enviar a /api/ingest (script de Python, simulador)
  //   transport 'ble'  -> Bluetooth desde el navegador
  r.post('/device', (req, res) => {
    const transport = req.body?.transport;
    if (!['ble', 'wifi', 'tcp'].includes(transport)) return res.status(400).json({ error: 'transport debe ser "ble", "wifi" o "tcp"' });
    let serial = String(req.body?.serial ?? '').trim();
    if (transport === 'tcp') {
      if (!serial) return res.status(400).json({ error: 'Falta el identificador de la pulsera' });
      serial = TCP_PREFIX + serial;
    }
    serial ||= `pulsera-${crypto.randomBytes(3).toString('hex')}`;
    const token = transport === 'wifi' ? `sp_${crypto.randomBytes(24).toString('base64url')}` : null;
    // Si la pulsera del equipo estaba con otro estudiante, se le pide recalibrar (su línea base era de otra persona).
    const previousOwner = db.prepare('SELECT student_id FROM devices WHERE serial = ?').get(serial)?.student_id;
    if (transport === 'tcp' && previousOwner && previousOwner !== Number(req.params.id)) {
      hub?.send(serial.slice(TCP_PREFIX.length), 'NUEVO');
    }
    try {
      db.transaction(() => {
        db.prepare('DELETE FROM devices WHERE student_id = ? OR serial = ?').run(req.params.id, serial);
        db.prepare('INSERT INTO devices (serial, student_id, transport, token_hash) VALUES (?, ?, ?, ?)')
          .run(serial, req.params.id, transport === 'ble' ? 'ble' : 'wifi', token && sha256(token));
      })();
    } catch (err) {
      return res.status(409).json({ error: 'No se pudo registrar la pulsera' });
    }
    res.status(201).json({ ...deviceOf(req.params.id), token });
  });

  // Comandos para la pulsera del equipo: CALIBRAR (misma persona) o NUEVO (cambio de estudiante).
  r.post('/device/command', (req, res) => {
    const command = String(req.body?.command ?? '').toUpperCase();
    if (!COMMANDS.includes(command)) return res.status(400).json({ error: `Comando inválido (${COMMANDS.join(' o ')})` });
    const device = deviceRow.get(req.params.id);
    if (!device?.serial.startsWith(TCP_PREFIX)) return res.status(400).json({ error: 'Esta pulsera no acepta comandos' });
    if (!hub?.send(device.serial.slice(TCP_PREFIX.length), command)) {
      return res.status(409).json({ error: 'La pulsera no está conectada' });
    }
    res.json({ ok: true });
  });

  r.delete('/device', (req, res) => {
    db.prepare('DELETE FROM devices WHERE student_id = ?').run(req.params.id);
    res.status(204).end();
  });

  // Mediciones recibidas por Bluetooth en el navegador del docente.
  r.post('/readings/live', (req, res) => {
    const parsed = parseLivePayload(req.body);
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    const device = deviceRow.get(req.params.id);
    const saved = saveLive(db, { studentId: Number(req.params.id), deviceId: device?.id }, parsed);
    res.status(201).json({ saved });
  });

  // Última medición, para el panel en vivo.
  r.get('/readings/latest', (req, res) => {
    const last = db.prepare(
      'SELECT ts, hr, rmssd, eda FROM readings WHERE student_id = ? ORDER BY ts DESC LIMIT 1').get(req.params.id);
    res.json({ reading: last ?? null, device: deviceOf(req.params.id) });
  });

  return r;
}

// Datos de la pulsera para la app (sin el hash del token).
//   kind: 'tcp' (pulsera del equipo), 'ble' o 'token' (envío con token: Python, simulador)
function describeDevice(d, hub) {
  if (!d) return null;
  const isTcp = d.serial.startsWith(TCP_PREFIX);
  return {
    id: d.id,
    serial: isTcp ? d.serial.slice(TCP_PREFIX.length) : d.serial,
    kind: isTcp ? 'tcp' : d.transport === 'ble' ? 'ble' : 'token',
    transport: d.transport,
    battery_pct: d.battery_pct,
    last_seen_at: d.last_seen_at,
    state: d.state,
    info: d.info ? JSON.parse(d.info) : null,
    connected: isTcp ? !!hub?.isConnected(d.serial.slice(TCP_PREFIX.length)) : undefined,
  };
}

// Pulseras del equipo conectadas al puerto TCP, para asignarlas a un estudiante.
export function tcpDeviceRoutes(db, hub) {
  const r = Router();
  const assigned = db.prepare(`
    SELECT d.student_id, s.first_name, s.last_name,
      EXISTS (SELECT 1 FROM room_teachers rt WHERE rt.room_id = s.room_id AND rt.teacher_id = ?) AS mine
    FROM devices d JOIN students s ON s.id = d.student_id WHERE d.serial = ?`);
  r.get('/', (req, res) => {
    res.json((hub?.list() ?? []).map((d) => {
      const a = assigned.get(req.teacher.id, TCP_PREFIX + d.id);
      return {
        ...d,
        assigned_to: a ? (a.mine ? { id: a.student_id, first_name: a.first_name, last_name: a.last_name } : { other: true }) : null,
      };
    }));
  });
  return r;
}

// Endpoint al que la pulsera WiFi envía sus mediciones: POST /api/ingest
// con el encabezado  Authorization: Bearer <token de la pulsera>
export function ingestRoutes(db) {
  const r = Router();
  const byToken = db.prepare('SELECT id, student_id FROM devices WHERE token_hash = ?');

  r.post('/', (req, res) => {
    const token = (req.get('authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
    const device = token && byToken.get(sha256(token));
    if (!device) return res.status(401).json({ error: 'Pulsera no registrada' });
    if (!device.student_id) return res.status(409).json({ error: 'Pulsera sin estudiante asignado' });
    const parsed = parseLivePayload(req.body);
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    const saved = saveLive(db, { studentId: device.student_id, deviceId: device.id }, parsed);
    res.status(201).json({ saved });
  });

  return r;
}

// Direcciones de este computador en la red local, para configurar la pulsera WiFi.
export function serverInfo(port, tcpPort) {
  const addresses = Object.values(os.networkInterfaces()).flat()
    .filter((a) => a && a.family === 'IPv4' && !a.internal)
    .map((a) => a.address);
  return { port, tcp_port: tcpPort ?? null, addresses, urls: addresses.map((ip) => `http://${ip}:${port}/api/ingest`) };
}
