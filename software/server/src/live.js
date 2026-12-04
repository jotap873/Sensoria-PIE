// Recepción de mediciones en tiempo real, sea desde una pulsera por WiFi
// (directo al servidor) o por Bluetooth (reenviadas por el navegador del docente).
//
// Cuerpo aceptado:
//   { "hr": 92, "rmssd": 58.3, "eda": 1210, "battery": 87 }
//   { "readings": [{ "hr": 92, "rmssd": 58, "eda": 1210, "ago_ms": 3000 }, ...], "battery": 87 }
// "ago_ms" (opcional) indica hace cuántos ms se tomó la medición; sirve para enviar
// juntas las mediciones guardadas mientras se perdió la conexión. La pulsera no
// tiene reloj, así que la hora la pone el servidor al recibir.

export const MAX_LIVE_BATCH = 600;

const num = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

export function parseLivePayload(body) {
  if (!body || typeof body !== 'object') return { error: 'Cuerpo inválido' };
  const items = Array.isArray(body.readings) ? body.readings : [body];
  if (items.length === 0) return { error: 'Sin mediciones' };
  if (items.length > MAX_LIVE_BATCH) return { error: `Máximo ${MAX_LIVE_BATCH} mediciones por envío` };
  const now = Date.now();
  const readings = [];
  for (const it of items) {
    const values = [num(it?.hr), num(it?.rmssd), num(it?.eda)];
    if (values.every((v) => v === null)) continue;
    const ago = Math.min(Math.max(num(it?.ago_ms) ?? 0, 0), 24 * 3600_000);
    readings.push({ ts: new Date(now - ago).toISOString(), hr: values[0], rmssd: values[1], eda: values[2] });
  }
  if (readings.length === 0) return { error: 'Las mediciones no traen HR, RMSSD ni EDA' };
  const battery = num(body.battery);
  return { readings, battery: battery === null ? null : Math.round(Math.min(Math.max(battery, 0), 100)) };
}

export function saveLive(db, { studentId, deviceId }, { readings, battery }) {
  const insert = db.prepare(`
    INSERT INTO readings (student_id, device_id, ts, hr, rmssd, eda)
    SELECT @student, @device, @ts, @hr, @rmssd, @eda
    WHERE NOT EXISTS (SELECT 1 FROM readings WHERE student_id = @student AND ts = @ts)`);
  db.transaction(() => {
    for (const r of readings) insert.run({ student: studentId, device: deviceId ?? null, ...r });
    if (deviceId) {
      db.prepare(`UPDATE devices SET last_seen_at = ?, battery_pct = COALESCE(?, battery_pct) WHERE id = ?`)
        .run(new Date().toISOString(), battery, deviceId);
    }
  })();
  return readings.length;
}
