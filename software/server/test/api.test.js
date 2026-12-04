import { test, before, after } from "node:test";
import assert from 'node:assert/strict';
import { openDb } from '../src/db.js';
import { createApp } from '../src/app.js';
import { seed } from '../src/seed.js';
import { hashPassword, verifyPassword } from '../src/auth.js';

let base;
let db;
let server;

before(async () => {
  db = openDb(':memory:');
  seed(db);
  // Otro docente con su propia sala, para probar el aislamiento entre docentes.
  const t2 = db.prepare('INSERT INTO teachers (username, full_name, password_hash) VALUES (?, ?, ?)')
    .run('otro', 'Otro Docente', hashPassword('clave5678')).lastInsertRowid;
  const r2 = db.prepare("INSERT INTO rooms (name) VALUES ('Sala ajena')").run().lastInsertRowid;
  db.prepare('INSERT INTO room_teachers VALUES (?, ?)').run(r2, t2);
  db.prepare("INSERT INTO students (room_id, first_name, last_name) VALUES (?, 'Ana', 'Ajena')").run(r2);

  server = createApp(db).listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

async function call(path, { method = 'GET', body, cookie } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json', ...(cookie && { cookie }) },
    body: body && JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null, setCookie: res.headers.get('set-cookie') };
}

async function loginAs(username, password) {
  const r = await call('/api/auth/login', { method: 'POST', body: { username, password } });
  assert.equal(r.status, 200);
  return r.setCookie.split(';')[0];
}

test('las contraseñas se guardan con hash y no en texto plano', () => {
  const h = hashPassword('secreto');
  assert.ok(!h.includes('secreto'));
  assert.ok(verifyPassword('secreto', h));
  assert.ok(!verifyPassword('otra', h));
  const stored = db.prepare("SELECT password_hash FROM teachers WHERE username = 'docente'").get();
  assert.match(stored.password_hash, /^scrypt\$/);
});

test('el login se bloquea tras muchos intentos fallidos, pero no por ingresos correctos', async () => {
  const { createApp: create } = await import('../src/app.js');
  const srv = create(db).listen(0);
  const url = `http://127.0.0.1:${srv.address().port}/api/auth/login`;
  const post = (password) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'docente', password }) });
  for (let i = 0; i < 12; i++) assert.equal((await post('demo1234')).status, 200);
  for (let i = 0; i < 10; i++) assert.equal((await post('mala')).status, 401);
  assert.equal((await post('demo1234')).status, 429);
  srv.close();
});

test('login rechaza credenciales incorrectas', async () => {
  assert.equal((await call('/api/auth/login', { method: 'POST', body: { username: 'docente', password: 'mala' } })).status, 401);
  assert.equal((await call('/api/auth/login', { method: 'POST', body: { username: 'nadie', password: 'x' } })).status, 401);
  assert.equal((await call('/api/auth/login', { method: 'POST', body: {} })).status, 400);
});

test('sesión persistente hasta cerrar sesión', async () => {
  assert.equal((await call('/api/auth/me')).status, 401);
  const cookie = await loginAs('docente', 'demo1234');
  const me = await call('/api/auth/me', { cookie });
  assert.equal(me.status, 200);
  assert.equal(me.body.username, 'docente');
  assert.equal(me.body.password_hash, undefined);
  await call('/api/auth/logout', { method: 'POST', cookie });
  assert.equal((await call('/api/auth/me', { cookie })).status, 401);
});

test('salas y lista de clase con estado de semáforo', async () => {
  const cookie = await loginAs('docente', 'demo1234');
  const rooms = await call('/api/rooms', { cookie });
  assert.equal(rooms.body.length, 2);
  assert.ok(!rooms.body.some((r) => r.name === 'Sala ajena'));

  const roomA = rooms.body.find((r) => r.name.startsWith('3°'));
  const detail = await call(`/api/rooms/${roomA.id}`, { cookie });
  assert.equal(detail.body.students.length, 4);
  const valentina = detail.body.students.find((s) => s.first_name === 'Valentina');
  assert.equal(valentina.status, 'yellow');
  const tomas = detail.body.students.find((s) => s.first_name === 'Tomás');
  assert.equal(tomas.status, 'offline');

  // Una lectura reciente pone al estudiante en verde.
  db.prepare('INSERT INTO readings (student_id, ts, hr, rmssd, eda) VALUES (?, ?, 90, 50, 2)')
    .run(tomas.id, new Date().toISOString());
  const again = await call(`/api/rooms/${roomA.id}`, { cookie });
  assert.equal(again.body.students.find((s) => s.id === tomas.id).status, 'green');
});

test('crear sala, agregar, editar y eliminar estudiante', async () => {
  const cookie = await loginAs('docente', 'demo1234');
  const room = await call('/api/rooms', { method: 'POST', cookie, body: { name: 'Sala nueva' } });
  assert.equal(room.status, 201);

  assert.equal((await call(`/api/rooms/${room.body.id}/students`, { method: 'POST', cookie, body: { first_name: 'X' } })).status, 400);
  const st = await call(`/api/rooms/${room.body.id}/students`, {
    method: 'POST', cookie, body: { first_name: 'Lucas', last_name: 'Vera', birth_date: '2016-03-01' },
  });
  assert.equal(st.status, 201);

  const upd = await call(`/api/students/${st.body.id}`, { method: 'PATCH', cookie, body: { diagnosis: 'TEA' } });
  assert.equal(upd.body.diagnosis, 'TEA');
  assert.equal(upd.body.first_name, 'Lucas');

  const ficha = await call(`/api/students/${st.body.id}`, { cookie });
  assert.equal(typeof ficha.body.age, 'number');
  assert.deepEqual(ficha.body.alerts, []);

  assert.equal((await call(`/api/students/${st.body.id}`, { method: 'DELETE', cookie })).status, 204);
  assert.equal((await call(`/api/students/${st.body.id}`, { cookie })).status, 404);
});

test('un docente no puede ver salas ni estudiantes de otro docente', async () => {
  const cookie = await loginAs('otro', 'clave5678');
  const rooms = await call('/api/rooms', { cookie });
  assert.deepEqual(rooms.body.map((r) => r.name), ['Sala ajena']);
  const ajena = db.prepare("SELECT id FROM students WHERE first_name = 'Tomás'").get();
  assert.equal((await call(`/api/students/${ajena.id}`, { cookie })).status, 404);
  assert.equal((await call(`/api/students/${ajena.id}`, { method: 'PATCH', cookie, body: { notes: 'x' } })).status, 404);
});

test('importar lecturas, graficarlas y calcular baseline desde un tramo', async () => {
  const cookie = await loginAs('docente', 'demo1234');
  const s = db.prepare("SELECT id FROM students WHERE first_name = 'Matías'").get();
  const start = Date.parse('2026-11-20T11:00:00.000Z');
  // 15 min de reposo (HR 90, RMSSD 60) y luego 15 min de activación (HR 120, RMSSD 30), 1 fila por segundo.
  const rows = [];
  for (let i = 0; i < 1800; i++) {
    const calm = i < 900;
    rows.push([start + i * 1000, calm ? 90 : 120, calm ? 60 : 30, calm ? 1000 : 1500]);
  }
  rows.push([start, null, null, null]); // fila vacía: se omite
  rows.push(['no-es-fecha', 80, 50, 1]); // fecha inválida: se omite

  const imp = await call(`/api/students/${s.id}/readings/import`, { method: 'POST', cookie, body: { rows } });
  assert.equal(imp.status, 201);
  assert.deepEqual(imp.body, { inserted: 1800, skipped: 2, duplicates: 0 });
  const again = await call(`/api/students/${s.id}/readings/import`, { method: 'POST', cookie, body: { rows } });
  assert.deepEqual(again.body, { inserted: 0, skipped: 2, duplicates: 1800 });

  const days = await call(`/api/students/${s.id}/readings/days?tz=-180`, { cookie });
  assert.deepEqual(days.body.map((d) => [d.day, d.count]), [['2026-11-20', 1800]]);

  const from = new Date(start).toISOString();
  const to = new Date(start + 1800 * 1000).toISOString();
  const data = await call(`/api/students/${s.id}/readings?from=${from}&to=${to}`, { cookie });
  assert.equal(data.body.stats.count, 1800);
  assert.equal(data.body.stats.hr_min, 90);
  assert.equal(data.body.stats.hr_max, 120);
  assert.ok(data.body.points.length <= 600 && data.body.points.length > 100);

  const calmEnd = new Date(start + 900 * 1000).toISOString();
  const bl = await call(`/api/students/${s.id}/baseline`, { method: 'POST', cookie, body: { from, to: calmEnd } });
  assert.equal(bl.status, 201);
  assert.equal(bl.body.hr_mean, 90);
  assert.equal(bl.body.rmssd_mean, 60);
  assert.equal(bl.body.duration_s, 899);
  const ficha = await call(`/api/students/${s.id}`, { cookie });
  assert.equal(ficha.body.baseline.id, bl.body.id);

  const del = await call(`/api/students/${s.id}/readings?from=${from}&to=${to}`, { method: 'DELETE', cookie });
  assert.equal(del.body.deleted, 1800);

  const other = await loginAs('otro', 'clave5678');
  assert.equal((await call(`/api/students/${s.id}/readings/import`, { method: 'POST', cookie: other, body: { rows } })).status, 404);
  assert.equal((await call(`/api/students/${s.id}/readings/days`, { cookie: other })).status, 404);
});

test('pulsera WiFi: registrar, enviar mediciones con token y ver estado en vivo', async () => {
  const cookie = await loginAs('docente', 'demo1234');
  const s = db.prepare("SELECT id, room_id FROM students WHERE first_name = 'Sofía'").get();

  const dev = await call(`/api/students/${s.id}/device`, { method: 'POST', cookie, body: { transport: 'wifi', serial: 'ESP32-A1' } });
  assert.equal(dev.status, 201);
  assert.match(dev.body.token, /^sp_/);
  assert.equal(dev.body.token_hash, undefined);
  const token = dev.body.token;

  const ingest = (body, tk = token) => fetch(`${base}/api/ingest`, {
    method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${tk}` }, body: JSON.stringify(body),
  });
  assert.equal((await ingest({ hr: 90 }, 'sp_falso')).status, 401);
  assert.equal((await ingest({ battery: 50 })).status, 400);
  assert.equal((await ingest({ hr: 95, rmssd: 55, eda: 1300, battery: 81 })).status, 201);
  // Lote con mediciones guardadas mientras no había conexión
  const batch = await ingest({ readings: [{ hr: 91, ago_ms: 3000 }, { hr: 92, ago_ms: 2000 }] });
  assert.equal((await batch.json()).saved, 2);

  const latest = await call(`/api/students/${s.id}/readings/latest`, { cookie });
  assert.equal(latest.body.reading.hr, 95);
  assert.equal(latest.body.device.battery_pct, 81);
  assert.equal(latest.body.device.serial, 'ESP32-A1');

  const room = await call(`/api/rooms/${s.room_id}`, { cookie });
  const row = room.body.students.find((x) => x.id === s.id);
  assert.equal(row.status, 'green');
  assert.equal(row.battery_pct, 81);

  const ficha = await call(`/api/students/${s.id}`, { cookie });
  assert.equal(ficha.body.device.token_hash, undefined);

  // Re-registrar invalida el token anterior
  await call(`/api/students/${s.id}/device`, { method: 'POST', cookie, body: { transport: 'wifi' } });
  assert.equal((await ingest({ hr: 90 })).status, 401);
  assert.equal((await call(`/api/students/${s.id}/device`, { method: 'DELETE', cookie })).status, 204);
  assert.equal((await call(`/api/students/${s.id}/device`, { cookie })).body, null);
});

test('pulsera Bluetooth: el navegador del docente reenvía las mediciones', async () => {
  const cookie = await loginAs('docente', 'demo1234');
  const s = db.prepare("SELECT id FROM students WHERE first_name = 'Benjamín'").get();
  await call(`/api/students/${s.id}/device`, { method: 'POST', cookie, body: { transport: 'ble', serial: 'Sensoria-01' } });
  const live = await call(`/api/students/${s.id}/readings/live`, { method: 'POST', cookie, body: { hr: 101, rmssd: 40, eda: 1500, battery: 64 } });
  assert.equal(live.status, 201);
  const latest = await call(`/api/students/${s.id}/readings/latest`, { cookie });
  assert.equal(latest.body.reading.rmssd, 40);
  assert.equal(latest.body.device.battery_pct, 64);

  const other = await loginAs('otro', 'clave5678');
  assert.equal((await call(`/api/students/${s.id}/readings/live`, { method: 'POST', cookie: other, body: { hr: 1 } })).status, 404);
  assert.equal((await call(`/api/students/${s.id}/device`, { method: 'POST', cookie: other, body: { transport: 'ble' } })).status, 404);
});

test('migración: una base de datos antigua recibe la columna token_hash', async () => {
  const { DatabaseSync } = await import('node:sqlite');
  const { openDb } = await import('../src/db.js');
  const os = await import('node:os');
  const path = await import('node:path');
  const fs = await import('node:fs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sensoria-'));
  const file = path.join(dir, 'old.db');
  const old = new DatabaseSync(file);
  old.exec(`CREATE TABLE devices (id INTEGER PRIMARY KEY, serial TEXT NOT NULL UNIQUE, student_id INTEGER,
    transport TEXT, battery_pct INTEGER, last_seen_at TEXT)`);
  old.close();
  const migrated = openDb(file);
  assert.ok(migrated.prepare('PRAGMA table_info(devices)').all().some((c) => c.name === 'token_hash'));
  migrated.close();
  fs.rmSync(dir, { recursive: true, force: true });
});
