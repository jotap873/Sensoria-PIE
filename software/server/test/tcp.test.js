import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { openDb } from '../src/db.js';
import { createApp } from '../src/app.js';
import { seed } from '../src/seed.js';
import { createTcpHub, parseLine } from '../src/tcp.js';

// Mismo formato que enviarDatosWiFi() en sketch_PPG_v2.ino
function lineaESP32(v) {
  const f = { BPM: 0, RMSSD: 0, RMSSD_BASAL: 0, CAMBIO: 0, ESTADO: 'SIN_DATOS', EDA: 0, EDA_TONICO: 0, EDA_FASICO: 0,
    SCR_MIN: 0, ESTRES: 0, ESTRES_RMSSD: 0, ESTRES_EDA: 0, EDA_BASAL: 0, SCR_BASAL: 0, EDA_USADA: 0,
    CALIDAD: 0, PARES: 0, PERDIDOS: 0, CALIB_PARES: 0, SESION: 0, ...v };
  return `BPM:${f.BPM.toFixed(2)},RMSSD:${f.RMSSD.toFixed(2)},RMSSD_BASAL:${f.RMSSD_BASAL.toFixed(2)},CAMBIO:${f.CAMBIO.toFixed(2)},ESTADO:${f.ESTADO},`
    + `EDA:${f.EDA.toFixed(2)},EDA_TONICO:${f.EDA_TONICO.toFixed(2)},EDA_FASICO:${f.EDA_FASICO.toFixed(2)},SCR_MIN:${f.SCR_MIN.toFixed(0)},`
    + `ESTRES:${f.ESTRES.toFixed(1)},ESTRES_RMSSD:${f.ESTRES_RMSSD.toFixed(1)},ESTRES_EDA:${f.ESTRES_EDA.toFixed(1)},EDA_BASAL:${f.EDA_BASAL.toFixed(2)},SCR_BASAL:${f.SCR_BASAL.toFixed(2)},EDA_USADA:${f.EDA_USADA},`
    + `CALIDAD:${f.CALIDAD.toFixed(0)},PARES:${f.PARES},PERDIDOS:${f.PERDIDOS},CALIB_PARES:${f.CALIB_PARES},SESION:${f.SESION}\n`;
}

let db, hub, server, base, tcpPort, cookie;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

before(async () => {
  db = openDb(':memory:');
  seed(db);
  hub = createTcpHub(db, { port: 0, host: '127.0.0.1' });
  tcpPort = await hub.start();
  server = createApp(db, { tcpHub: hub, tcpPort }).listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  const login = await fetch(`${base}/api/auth/login`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'docente', password: 'demo1234' }),
  });
  cookie = login.headers.get('set-cookie').split(';')[0];
});

after(async () => { await hub.stop(); server.close(); });

const api = async (path, { method = 'GET', body } = {}) => {
  const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', cookie }, body: body && JSON.stringify(body) });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
};

function conectarPulsera() {
  const socket = net.connect(tcpPort, '127.0.0.1');
  const recibidos = [];
  socket.setEncoding('utf8');
  socket.on('data', (d) => recibidos.push(...d.split('\n').filter(Boolean)));
  return new Promise((resolve) => socket.on('connect', () => resolve({ socket, recibidos })));
}

test('parseLine entiende el mensaje del ESP32', () => {
  const f = parseLine(lineaESP32({ BPM: 72.5, ESTADO: 'VERDE' }));
  assert.equal(f.BPM, '72.50');
  assert.equal(f.ESTADO, 'VERDE');
  assert.equal(f.SESION, '0');
});

test('pulsera del equipo: detectar, asignar, recibir datos, alertas y comandos', async () => {
  const s = db.prepare("SELECT id FROM students WHERE first_name = 'Matías'").get();
  const { socket, recibidos } = await conectarPulsera();

  // 1. Antes de asignarla, aparece como detectada y no guarda datos
  socket.write(lineaESP32({ ESTADO: 'CALIBRANDO', BPM: 80, CALIB_PARES: 10, CALIDAD: 90 }));
  await wait(100);
  const detectadas = await api('/api/tcp/devices');
  assert.equal(detectadas.body.length, 1);
  const pulsera = detectadas.body[0];
  assert.equal(pulsera.id, 'ip:127.0.0.1');
  assert.equal(pulsera.connected, true);
  assert.equal(pulsera.values.estado, 'CALIBRANDO');
  assert.equal(pulsera.assigned_to, null);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM readings WHERE student_id = ?').get(s.id).n, 0);

  // 2. Asignar al estudiante
  const asignada = await api(`/api/students/${s.id}/device`, { method: 'POST', body: { transport: 'tcp', serial: pulsera.id } });
  assert.equal(asignada.status, 201);
  assert.equal(asignada.body.kind, 'tcp');
  assert.equal(asignada.body.token, null);

  // 3. Calibrando: el semáforo lo muestra
  socket.write(lineaESP32({ ESTADO: 'CALIBRANDO', BPM: 81, RMSSD: 44, EDA: 800, CALIB_PARES: 60, CALIDAD: 90 }));
  await wait(100);
  let room = await api('/api/rooms/1');
  assert.equal(room.body.students.find((x) => x.id === s.id).status, 'calibrating');

  // 4. Termina la calibración (SESION 1): se guarda el baseline del estudiante
  socket.write(lineaESP32({ ESTADO: 'VERDE', BPM: 80, RMSSD: 45, RMSSD_BASAL: 46, EDA: 805, EDA_BASAL: 802, SESION: 1, CALIDAD: 95 }));
  await wait(100);
  let ficha = await api(`/api/students/${s.id}`);
  assert.equal(ficha.body.status, 'green');
  assert.equal(ficha.body.baseline.rmssd_mean, 46);
  assert.equal(ficha.body.baseline.eda_mean, 802);
  assert.ok(Math.abs(ficha.body.baseline.hr_mean - 80.5) < 0.01); // promedio de HR de los últimos minutos

  // 5. Amarillo -> se abre una alerta y aparece en el aviso del docente
  socket.write(lineaESP32({ ESTADO: 'AMARILLO', BPM: 95, RMSSD: 30, RMSSD_BASAL: 46, EDA: 900, SESION: 1, ESTRES: 40 }));
  await wait(100);
  let abiertas = await api('/api/alerts/open');
  const mia = abiertas.body.find((a) => a.student_id === s.id);
  assert.equal(mia.level, 'yellow');
  assert.equal(mia.room_name, '3° Básico A — PIE');

  // 6. Escala a rojo: la misma alerta sube de nivel
  socket.write(lineaESP32({ ESTADO: 'ROJO', BPM: 110, RMSSD: 20, RMSSD_BASAL: 46, EDA: 1000, SESION: 1, ESTRES: 70 }));
  await wait(100);
  abiertas = await api('/api/alerts/open');
  assert.equal(abiertas.body.find((a) => a.student_id === s.id).level, 'red');
  room = await api('/api/rooms/1');
  assert.equal(room.body.students.find((x) => x.id === s.id).status, 'red');

  // 7. Vuelve a verde: se cierra la alerta; el docente registra el resultado
  socket.write(lineaESP32({ ESTADO: 'VERDE', BPM: 85, RMSSD: 42, RMSSD_BASAL: 46, EDA: 820, SESION: 1 }));
  await wait(100);
  ficha = await api(`/api/students/${s.id}`);
  assert.equal(ficha.body.alerts.length, 1);
  assert.equal(ficha.body.alerts[0].level, 'red');
  assert.ok(ficha.body.alerts[0].ended_at);
  const nota = await api(`/api/students/${s.id}/alerts/${ficha.body.alerts[0].id}`, {
    method: 'PATCH', body: { outcome: 'intervened', notes: 'Pausa sensorial en rincón de calma' },
  });
  assert.equal(nota.body.outcome, 'intervened');
  assert.equal((await api(`/api/students/${s.id}/alerts/${ficha.body.alerts[0].id}`, { method: 'PATCH', body: { outcome: 'x' } })).status, 400);

  // 8. Comandos hacia la pulsera
  assert.equal((await api(`/api/students/${s.id}/device/command`, { method: 'POST', body: { command: 'CALIBRAR' } })).status, 200);
  assert.equal((await api(`/api/students/${s.id}/device/command`, { method: 'POST', body: { command: 'BORRAR' } })).status, 400);
  await wait(100);
  assert.deepEqual(recibidos, ['CALIBRAR']);

  // 9. Datos guardados para los gráficos (BPM 0 = sin dato)
  const lecturas = db.prepare('SELECT hr, rmssd, eda FROM readings WHERE student_id = ? ORDER BY ts').all(s.id);
  assert.equal(lecturas.length, 5);
  assert.deepEqual({ ...lecturas[0] }, { hr: 81, rmssd: 44, eda: 800 });

  // 10. Si se corta la conexión con una alerta abierta, se cierra
  socket.write(lineaESP32({ ESTADO: 'AMARILLO', BPM: 96, RMSSD: 31, RMSSD_BASAL: 46, SESION: 1 }));
  await wait(100);
  socket.destroy();
  await wait(150);
  abiertas = await api('/api/alerts/open');
  assert.equal(abiertas.body.filter((a) => a.student_id === s.id).length, 0);
  assert.equal((await api(`/api/students/${s.id}/device/command`, { method: 'POST', body: { command: 'NUEVO' } })).status, 409);
});

test('mensajes incompletos o basura no rompen el receptor', async () => {
  const { socket } = await conectarPulsera();
  socket.write('hola\n\n:::\nBPM:abc,ESTADO:\n');
  socket.write(lineaESP32({ ESTADO: 'VERDE', BPM: 70 }).slice(0, 20)); // línea cortada a la mitad
  await wait(100);
  assert.ok((await api('/api/tcp/devices')).status === 200);
  socket.destroy();
});
