import { Router } from 'express';

const OUTCOMES = ['intervened', 'escalated', 'resolved'];

// Alertas abiertas en las salas del docente (para el aviso en pantalla).
export function openAlertRoutes(db) {
  const r = Router();
  r.get('/', (req, res) => {
    res.json(db.prepare(`
      SELECT a.id, a.level, a.started_at, s.id AS student_id, s.first_name, s.last_name, r.name AS room_name
      FROM alerts a
      JOIN students s ON s.id = a.student_id
      JOIN rooms r ON r.id = a.room_id
      JOIN room_teachers rt ON rt.room_id = a.room_id AND rt.teacher_id = ?
      WHERE a.ended_at IS NULL
      ORDER BY a.level = 'red' DESC, a.started_at`).all(req.teacher.id));
  });
  return r;
}

// Registrar qué pasó en una alerta (trazabilidad). Montado en /api/students/:id
export function alertOutcomeRoutes(db) {
  const r = Router({ mergeParams: true });
  r.patch('/alerts/:alertId', (req, res) => {
    const alert = db.prepare(`
      SELECT a.id FROM alerts a JOIN room_teachers rt ON rt.room_id = a.room_id
      WHERE a.id = ? AND a.student_id = ? AND rt.teacher_id = ?`).get(req.params.alertId, req.params.id, req.teacher.id);
    if (!alert) return res.status(404).json({ error: 'Alerta no encontrada' });
    const { outcome, notes } = req.body ?? {};
    if (outcome !== undefined && outcome !== null && !OUTCOMES.includes(outcome)) {
      return res.status(400).json({ error: 'Resultado inválido' });
    }
    if (outcome !== undefined) db.prepare('UPDATE alerts SET outcome = ? WHERE id = ?').run(outcome, alert.id);
    if (notes !== undefined) db.prepare('UPDATE alerts SET notes = ? WHERE id = ?').run(String(notes ?? '').trim() || null, alert.id);
    res.json(db.prepare('SELECT * FROM alerts WHERE id = ?').get(alert.id));
  });
  return r;
}
