import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { needsStart, parseMeasurements, toAbsoluteRows } from '../src/csv.js';

test('CSV con millis() del ESP32 y encabezado', () => {
  const p = parseMeasurements('tiempo_ms,hr,rmssd,eda\n5000,90,60,1200\n6000,91.5,58,1210\n');
  assert.equal(p.timeKind, 'number');
  assert.equal(p.numberMode, 'rel_ms');
  assert.ok(needsStart(p, p.numberMode));
  const start = Date.parse('2026-11-20T11:00:00Z');
  assert.deepEqual(toAbsoluteRows(p, { numberMode: 'rel_ms', start }), [
    [start, 90, 60, 1200],
    [start + 1000, 91.5, 58, 1210],
  ]);
});

test('Excel en español: punto y coma y coma decimal, encabezados con unidades', () => {
  const p = parseMeasurements('Fecha;Frecuencia cardíaca (BPM);RMSSD (ms);GSR\n20/11/2026 08:00:00;90,5;60,2;1,25\n20/11/2026 08:00:01;91;;1,3\n');
  assert.deepEqual(p.fields, ['hr', 'rmssd', 'eda']);
  assert.equal(p.timeKind, 'datetime');
  assert.equal(p.rows[0].hr, 90.5);
  assert.equal(p.rows[0].eda, 1.25);
  assert.equal(p.rows[1].rmssd, null);
  assert.equal(p.rows[0].t, new Date(2026, 10, 20, 8, 0, 0).getTime());
  assert.ok(!needsStart(p, p.numberMode));
});

test('copia del Monitor Serie de Arduino: sin encabezado, con marcas de tiempo y mensajes', () => {
  const text = [
    '10:15:00.001 -> Iniciando MAX30102...',
    '10:15:00.500 -> Sensor listo',
    '10:15:01.000 -> 1000,88,55,2048',
    '10:15:02.000 -> 2000,89,54,2050',
    '10:15:02.500 -> Dedo no detectado',
    '10:15:03.000 -> 3000,nan,nan,2051',
  ].join('\n');
  const p = parseMeasurements(text);
  assert.equal(p.hasHeader, false);
  assert.equal(p.rows.length, 3);
  assert.equal(p.skipped, 1);
  assert.deepEqual(p.rows[2], { t: 3000, hr: null, rmssd: null, eda: 2051 });
});

test('solo hora del día y solo algunas señales', () => {
  const p = parseMeasurements('hora,bpm\n08:00:00,90\n08:00:01,92\n');
  assert.equal(p.timeKind, 'timeofday');
  assert.deepEqual(p.fields, ['hr']);
  const midnight = new Date(2026, 10, 20).getTime();
  assert.equal(toAbsoluteRows(p, { start: midnight })[1][0], midnight + 8 * 3600_000 + 1000);
});

test('fecha Unix en segundos se detecta sola', () => {
  const p = parseMeasurements('timestamp,eda\n1795000000,1.2\n');
  assert.equal(p.numberMode, 'epoch_s');
  assert.equal(toAbsoluteRows(p, { numberMode: p.numberMode })[0][0], 1795000000000);
});

test('errores comprensibles', () => {
  assert.throws(() => parseMeasurements(''), /vacío/);
  assert.throws(() => parseMeasurements('hr,eda\n90,1\n'), /columna de tiempo/);
  assert.throws(() => parseMeasurements('tiempo,temperatura\n1,36\n'), /columnas de datos/);
});

test('el archivo de ejemplo se lee completo', () => {
  const p = parseMeasurements(fs.readFileSync(new URL('../public/ejemplo_mediciones.csv', import.meta.url), 'utf8'));
  assert.equal(p.rows.length, 1500);
  assert.equal(p.skipped, 0);
});
