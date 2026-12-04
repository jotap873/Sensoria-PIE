import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import Semaforo from './Semaforo.jsx';
import StudentName from './StudentName.jsx';

const POLL_MS = 4000;

// Aviso silencioso (sin sonido) en la pantalla del docente cuando un estudiante pasa
// a amarillo o rojo. Respeta el modo discreto (solo iniciales).
export default function AlertBar() {
  const [alerts, setAlerts] = useState([]);
  const [hidden, setHidden] = useState(() => new Set());

  useEffect(() => {
    const load = () => api.openAlerts().then(setAlerts).catch(() => {});
    load();
    const t = setInterval(load, POLL_MS);
    return () => clearInterval(t);
  }, []);

  // Si una alerta escala de amarillo a rojo, vuelve a mostrarse aunque se haya ocultado.
  const visible = alerts.filter((a) => !hidden.has(`${a.id}:${a.level}`));

  useEffect(() => {
    const base = document.title.replace(/^\(\d+\) /, '');
    document.title = visible.length ? `(${visible.length}) ${base}` : base;
  }, [visible.length]);

  if (visible.length === 0) return null;
  return (
    <div className="alert-bar" role="status">
      {visible.map((a) => {
        const minutes = Math.max(0, Math.round((Date.now() - Date.parse(a.started_at)) / 60000));
        return (
          <div key={a.id} className={`alert-item alert-${a.level}`}>
            <Semaforo status={a.level} />
            <span className="grow">
              <strong><StudentName student={a} /></strong>
              <span className="muted small"> · {a.room_name} · {minutes < 1 ? 'recién' : `hace ${minutes} min`}</span>
            </span>
            <Link to={`/estudiantes/${a.student_id}`}>Ver</Link>
            <button className="secondary" aria-label="Ocultar aviso"
              onClick={() => setHidden((h) => new Set(h).add(`${a.id}:${a.level}`))}>Ocultar</button>
          </div>
        );
      })}
    </div>
  );
}
