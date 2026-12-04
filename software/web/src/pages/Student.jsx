import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import Semaforo from '../components/Semaforo.jsx';
import StudentName from '../components/StudentName.jsx';
import StudentForm from '../components/StudentForm.jsx';
import Physiology from '../components/Physiology.jsx';
import DeviceCard from '../components/DeviceCard.jsx';

const LEVEL = { yellow: 'Amarillo', red: 'Rojo' };
const OUTCOME = { intervened: 'Intervención a tiempo', escalated: 'Escaló a crisis', resolved: 'Se resolvió solo' };
const fmt = (iso) => iso ? new Date(iso).toLocaleString('es-CL') : '—';
const n1 = (v) => v.toLocaleString('es-CL', { maximumFractionDigits: 1 });
const minutes = (a, b) => Math.round((new Date(b) - new Date(a)) / 60000);

export default function Student() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [s, setS] = useState(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);

  const load = () => api.student(id).then(setS).catch((e) => setError(e.message));
  useEffect(() => {
    load();
    const t = setInterval(() => api.student(id).then(setS).catch(() => {}), 10_000); // estado del semáforo
    return () => clearInterval(t);
  }, [id]);

  if (error) return <p className="error">{error}</p>;
  if (!s) return <p className="muted">Cargando…</p>;

  const remove = async () => {
    if (!confirm(`¿Eliminar a ${s.first_name} ${s.last_name} y todo su historial? Esta acción no se puede deshacer.`)) return;
    await api.deleteStudent(s.id);
    navigate(`/salas/${s.room_id}`);
  };

  return (
    <>
      <Link to={`/salas/${s.room_id}`} className="muted">← {s.room_name}</Link>
      <div className="row between">
        <h1><StudentName student={s} /></h1>
        <Semaforo status={s.status} />
      </div>

      {editing ? (
        <StudentForm
          initial={s}
          onCancel={() => setEditing(false)}
          onSubmit={async (data) => { await api.updateStudent(s.id, data); setEditing(false); load(); }}
        />
      ) : (
        <section className="card">
          <div className="row between"><h2>Datos personales</h2><button className="secondary" onClick={() => setEditing(true)}>Editar</button></div>
          <dl className="facts">
            <dt>Edad</dt><dd>{s.age != null ? `${s.age} años` : '—'}</dd>
            <dt>Curso</dt><dd>{s.course || '—'}</dd>
            <dt>Diagnóstico</dt><dd>{s.diagnosis || '—'}</dd>
            <dt>Observaciones</dt><dd>{s.notes || '—'}</dd>
          </dl>
        </section>
      )}

      <DeviceCard student={s} />

      <section className="card">
        <h2>Baseline</h2>
        <dl className="facts">
          <dt>Valores en reposo</dt>
          <dd>{s.baseline
            ? `HR ${n1(s.baseline.hr_mean)} lpm · RMSSD ${n1(s.baseline.rmssd_mean)} ms${s.baseline.eda_mean != null ? ` · EDA ${n1(s.baseline.eda_mean)}` : ''}`
              + ` · ${s.baseline.duration_s ? `${Math.round(s.baseline.duration_s / 60)} min, ` : ''}calibrado ${fmt(s.baseline.created_at + 'Z')}`
            : 'Sin calibrar'}</dd>
        </dl>
        <p className="muted small">
          {s.device?.serial?.startsWith('tcp:')
            ? 'La pulsera calibra sola al detectar pulso estable (1 a 2 min en reposo) y el baseline se guarda aquí. Para repetirla usa “Calibrar de nuevo” en la tarjeta Pulsera.'
            : 'Para calibrar: mide 10–15 min en reposo (con la pulsera conectada o importando un archivo) y usa “Usar este tramo como baseline” en los gráficos de abajo.'}
        </p>
      </section>

      <section className="card">
        <h2>Historial de alertas</h2>
        {s.alerts.length === 0 ? <p className="muted">Sin alertas registradas.</p> : (
          <table>
            <thead><tr><th>Nivel</th><th>Inicio</th><th>Duración</th><th>Resultado</th></tr></thead>
            <tbody>
              {s.alerts.map((a) => (
                <tr key={a.id}>
                  <td><Semaforo status={a.level} showLabel={false} /> {LEVEL[a.level]}</td>
                  <td>{fmt(a.started_at)}</td>
                  <td>{a.ended_at ? `${minutes(a.started_at, a.ended_at)} min` : 'En curso'}</td>
                  <td>
                    <select className="outcome" value={a.outcome ?? ''} aria-label="Resultado de la alerta"
                      onChange={(e) => api.updateAlert(s.id, a.id, { outcome: e.target.value || null }).then(load)}>
                      <option value="">Sin registrar</option>
                      {Object.entries(OUTCOME).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                    {a.notes && <div className="muted small">{a.notes}</div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <Physiology student={s} onBaselineChange={load} />

      <button className="danger" onClick={remove}>Eliminar estudiante</button>
    </>
  );
}
