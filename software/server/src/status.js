// Estado tipo semáforo de cada estudiante, derivado de los datos guardados:
//   'red' / 'yellow' -> hay una alerta abierta (sin ended_at) de ese nivel
//   'calibrating'    -> la pulsera está midiendo la línea base
//   'nodata'         -> la pulsera está conectada pero aún no logra una lectura estable
//   'green'          -> pulsera enviando datos recientes y sin alerta abierta
//   'offline'        -> sin pulsera conectada / sin datos recientes
// Las alertas las abre y cierra el receptor de la pulsera (tcp.js) según el
// estado que calcula el propio ESP32.

export const ONLINE_WINDOW_S = 30;
const RECENT = `strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-${ONLINE_WINDOW_S} seconds')`;

export const STUDENT_STATUS_SQL = `
  CASE
    WHEN EXISTS (SELECT 1 FROM alerts a WHERE a.student_id = s.id AND a.ended_at IS NULL AND a.level = 'red') THEN 'red'
    WHEN EXISTS (SELECT 1 FROM alerts a WHERE a.student_id = s.id AND a.ended_at IS NULL AND a.level = 'yellow') THEN 'yellow'
    WHEN EXISTS (SELECT 1 FROM devices dv WHERE dv.student_id = s.id AND dv.state = 'CALIBRANDO'
                 AND dv.last_seen_at >= ${RECENT}) THEN 'calibrating'
    WHEN EXISTS (SELECT 1 FROM devices dv WHERE dv.student_id = s.id AND dv.state = 'SIN_DATOS'
                 AND dv.last_seen_at >= ${RECENT}) THEN 'nodata'
    WHEN EXISTS (SELECT 1 FROM readings rd WHERE rd.student_id = s.id AND rd.ts >= ${RECENT}) THEN 'green'
    ELSE 'offline'
  END`;
