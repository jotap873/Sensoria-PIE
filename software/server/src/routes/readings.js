import { Router } from 'express';

// Datos fisiológicos de un estudiante: importación desde archivo (CSV procesado
// en el navegador), consulta para gráficos y cálculo de baseline desde un tramo.
// Montado en /api/students/:id

export const MAX_IMPORT_ROWS = 500_000;
const MAX_CHART_POINTS = 600;

const toMs = (v) => {
  const ms = typeof v === 'number' ? v : Date.parse(v);
  return Number.isFinite(ms) ? ms : null;
};
const num = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const TS_MS_SQL = 'CAST(ROUND((julianday(ts) - 2440587.5) * 86400000) AS INTEGER)';

export default function readingRoutes(db) {
  const r = Router({ mergeParams: true });

  const ownStudent = db.prepare(`
    SELECT s.id FROM students s JOIN room_teachers rt ON rt.room_id = s.room_id
    WHERE s.id = ? AND rt.teacher_id = ?`);

  r.use(['/readings', '/baseline'], (req, res, next) => {
    if (!ownStudent.get(req.params.id, req.teacher.id)) {
      return res.status(404).json({ error: 'Estudiante no encontrado' });
    }
    next();
  });

  function parseRange(q) {
    const from = toMs(q.from);
    const to = toMs(q.to);
    if (from === null || to === null || to <= from) return null;
    return { from, to, fromIso: new Date(from).toISOString(), toIso: new Date(to).toISOString() };
  }

  // Cuerpo: { rows: [[timestamp_ms, hr, rmssd, eda], ...] }
  r.post('/readings/import', (req, res) => {
    const rows = req.body?.rows;
    if (!Array.isArray(rows) || rows.length === 0) {
      return res.status(400).json({ error: 'No se recibieron datos' });
    }
    if (rows.length > MAX_IMPORT_ROWS) {
      return res.status(400).json({ error: `Máximo ${MAX_IMPORT_ROWS.toLocaleString('es-CL')} filas por archivo` });
    }
    // Si se importa dos veces el mismo archivo, las mediciones repetidas (mismo instante) se omiten.
    const insert = db.prepare(`
      INSERT INTO readings (student_id, ts, hr, rmssd, eda)
      SELECT @id, @ts, @hr, @rmssd, @eda
      WHERE NOT EXISTS (SELECT 1 FROM readings WHERE student_id = @id AND ts = @ts)`);
    let inserted = 0;
    let skipped = 0;
    let duplicates = 0;
    db.transaction(() => {
      for (const row of rows) {
        const [t, hr, rmssd, eda] = Array.isArray(row) ? row : [];
        const ms = toMs(t);
        const values = [num(hr), num(rmssd), num(eda)];
        if (ms === null || values.every((v) => v === null)) { skipped++; continue; }
        const [hrV, rmssdV, edaV] = values;
        const { changes } = insert.run({ id: req.params.id, ts: new Date(ms).toISOString(), hr: hrV, rmssd: rmssdV, eda: edaV });
        if (changes) inserted++; else duplicates++;
      }
    })();
    res.status(201).json({ inserted, skipped, duplicates });
  });

  // Días con datos, agrupados según la zona horaria del navegador (tz en minutos, ej. -180 para Chile).
  r.get('/readings/days', (req, res) => {
    const tz = Math.trunc(Number(req.query.tz) || 0);
    if (Math.abs(tz) > 14 * 60) return res.status(400).json({ error: 'tz inválido' });
    const days = db.prepare(`
      SELECT date(ts, ?) AS day, COUNT(*) AS count, MIN(ts) AS first_ts, MAX(ts) AS last_ts
      FROM readings WHERE student_id = ?
      GROUP BY day ORDER BY day DESC`).all(`${tz} minutes`, req.params.id);
    res.json(days);
  });

  // Lecturas de un rango, promediadas en tramos para que el gráfico no tenga miles de puntos.
  r.get('/readings', (req, res) => {
    const range = parseRange(req.query);
    if (!range) return res.status(400).json({ error: 'Rango de fechas inválido' });
    const bucketMs = Math.max(1000, Math.ceil((range.to - range.from) / MAX_CHART_POINTS));
    const points = db.prepare(`
      SELECT CAST((${TS_MS_SQL} - @from) / @bucket AS INTEGER) AS b,
        AVG(hr) AS hr, AVG(rmssd) AS rmssd, AVG(eda) AS eda
      FROM readings
      WHERE student_id = @id AND ts >= @fromIso AND ts < @toIso
      GROUP BY b ORDER BY b`).all({ id: req.params.id, from: range.from, bucket: bucketMs, fromIso: range.fromIso, toIso: range.toIso })
      .map(({ b, hr, rmssd, eda }) => ({ t: range.from + b * bucketMs + bucketMs / 2, hr, rmssd, eda }));
    const stats = db.prepare(`
      SELECT COUNT(*) AS count, MIN(ts) AS first_ts, MAX(ts) AS last_ts,
        AVG(hr) AS hr_avg, MIN(hr) AS hr_min, MAX(hr) AS hr_max,
        AVG(rmssd) AS rmssd_avg, MIN(rmssd) AS rmssd_min, MAX(rmssd) AS rmssd_max,
        AVG(eda) AS eda_avg, MIN(eda) AS eda_min, MAX(eda) AS eda_max
      FROM readings WHERE student_id = ? AND ts >= ? AND ts < ?`).get(req.params.id, range.fromIso, range.toIso);
    res.json({ bucket_ms: bucketMs, points, stats });
  });

  r.delete('/readings', (req, res) => {
    const range = parseRange(req.query);
    if (!range) return res.status(400).json({ error: 'Rango de fechas inválido' });
    const { changes } = db.prepare('DELETE FROM readings WHERE student_id = ? AND ts >= ? AND ts < ?')
      .run(req.params.id, range.fromIso, range.toIso);
    res.json({ deleted: changes });
  });

  // Calcula el baseline como el promedio de un tramo en reposo (protocolo: 10 a 15 min).
  r.post('/baseline', (req, res) => {
    const range = parseRange(req.body ?? {});
    if (!range) return res.status(400).json({ error: 'Rango de fechas inválido' });
    const avg = db.prepare(`
      SELECT AVG(hr) AS hr, AVG(rmssd) AS rmssd, AVG(eda) AS eda, MIN(ts) AS first_ts, MAX(ts) AS last_ts
      FROM readings WHERE student_id = ? AND ts >= ? AND ts < ?`).get(req.params.id, range.fromIso, range.toIso);
    if (avg.hr === null || avg.rmssd === null) {
      return res.status(400).json({ error: 'El tramo no tiene datos de HR y RMSSD' });
    }
    const round = (v) => (v === null ? null : Math.round(v * 100) / 100);
    const durationS = Math.round((Date.parse(avg.last_ts) - Date.parse(avg.first_ts)) / 1000);
    const baseline = db.transaction(() => {
      db.prepare('UPDATE baselines SET active = 0 WHERE student_id = ?').run(req.params.id);
      const { lastInsertRowid } = db.prepare(`
        INSERT INTO baselines (student_id, hr_mean, rmssd_mean, eda_mean, duration_s) VALUES (?, ?, ?, ?, ?)`)
        .run(req.params.id, round(avg.hr), round(avg.rmssd), round(avg.eda), durationS);
      return db.prepare('SELECT * FROM baselines WHERE id = ?').get(lastInsertRowid);
    })();
    res.status(201).json(baseline);
  });

  return r;
}
