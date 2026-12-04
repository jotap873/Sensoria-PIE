import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import LineChart, { digitsFor } from './LineChart.jsx';
import ImportReadings from './ImportReadings.jsx';

const SIGNALS = [
  { field: 'hr', title: 'Frecuencia cardíaca (HR)', unit: 'lpm', baseline: 'hr_mean' },
  { field: 'rmssd', title: 'Variabilidad cardíaca (RMSSD)', unit: 'ms', baseline: 'rmssd_mean' },
  { field: 'eda', title: 'Actividad electrodérmica (EDA)', unit: '', baseline: 'eda_mean' }, // unidad según la pulsera
];

const pad = (n) => String(n).padStart(2, '0');
const hhmm = (ms) => { const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const localDay = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const fmtDay = (day) => new Date(`${day}T12:00:00`).toLocaleDateString('es-CL', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const fmtNum = (v, ref) => (v == null ? '—' : v.toLocaleString('es-CL', { maximumFractionDigits: digitsFor(ref), minimumFractionDigits: digitsFor(ref) }));

// Duración recomendada para la calibración basal según el protocolo del proyecto.
const BASELINE_MIN = 10;
const BASELINE_MAX = 15;

export default function Physiology({ student, onBaselineChange }) {
  const [days, setDays] = useState(null);
  const [day, setDay] = useState('');
  const [fromTime, setFromTime] = useState('');
  const [toTime, setToTime] = useState('');
  const [data, setData] = useState(null);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [tick, setTick] = useState(0);
  const autoEnd = useRef(''); // última hora "hasta" puesta automáticamente

  const selectDay = useCallback((d, list) => {
    const info = list.find((x) => x.day === d);
    setDay(d);
    if (info) {
      setFromTime(hhmm(Date.parse(info.first_ts)));
      autoEnd.current = hhmm(Date.parse(info.last_ts) + 60_000);
      setToTime(autoEnd.current);
    }
  }, []);

  const loadDays = useCallback(async (preferMs) => {
    const list = await api.readingDays(student.id);
    setDays(list);
    if (list.length === 0) { setDay(''); setData(null); return; }
    const wanted = preferMs ? localDay(preferMs) : null;
    selectDay(list.some((d) => d.day === wanted) ? wanted : list[0].day, list);
  }, [student.id, selectDay]);

  useEffect(() => { loadDays().catch((e) => setError(e.message)); }, [loadDays]);

  // Con la pulsera conectada llegan datos nuevos: refrescar cada 10 s. Si se está viendo
  // el día de hoy hasta la última medición, el tramo se extiende solo.
  useEffect(() => {
    const t = setInterval(async () => {
      try {
        const list = await api.readingDays(student.id);
        setDays(list);
        if (list.length === 0) return;
        if (!day) { selectDay(list[0].day, list); return; }
        const info = list.find((d) => d.day === day);
        if (info && day === localDay(Date.now())) {
          const end = hhmm(Date.parse(info.last_ts) + 60_000);
          setToTime((prev) => (prev >= autoEnd.current ? end : prev));
          autoEnd.current = end;
        }
        setTick((n) => n + 1);
      } catch { /* se reintenta en el próximo ciclo */ }
    }, 10_000);
    return () => clearInterval(t);
  }, [student.id, day, selectDay]);

  const from = day && fromTime ? new Date(`${day}T${fromTime}`).getTime() : NaN;
  const to = day && toTime ? new Date(`${day}T${toTime}`).getTime() : NaN;
  const validRange = Number.isFinite(from) && Number.isFinite(to) && to > from;

  useEffect(() => {
    if (!validRange) { setData(null); return; }
    let alive = true;
    api.readings(student.id, new Date(from).toISOString(), new Date(to).toISOString())
      .then((d) => alive && setData(d))
      .catch((e) => alive && setError(e.message));
    return () => { alive = false; };
  }, [student.id, from, to, validRange, tick]);

  const useAsBaseline = async () => {
    const minutes = Math.round((to - from) / 60000);
    const warn = minutes < BASELINE_MIN || minutes > BASELINE_MAX + 5
      ? `\n\nOjo: el tramo dura ${minutes} min y el protocolo recomienda ${BASELINE_MIN} a ${BASELINE_MAX} min en reposo.` : '';
    if (!confirm(`¿Usar el tramo ${fromTime}–${toTime} como baseline de ${student.first_name}?` +
      `\nSe calculará el promedio de HR, RMSSD y EDA y reemplazará el baseline actual.${warn}`)) return;
    try {
      await api.setBaseline(student.id, new Date(from).toISOString(), new Date(to).toISOString());
      setMessage('Baseline actualizado.');
      onBaselineChange();
    } catch (e) { setError(e.message); }
  };

  const removeRange = async () => {
    if (!confirm(`¿Eliminar las ${data.stats.count.toLocaleString('es-CL')} mediciones entre ${fromTime} y ${toTime}? No se puede deshacer.`)) return;
    try {
      const { deleted } = await api.deleteReadings(student.id, new Date(from).toISOString(), new Date(to).toISOString());
      setMessage(`${deleted.toLocaleString('es-CL')} mediciones eliminadas.`);
      await loadDays();
    } catch (e) { setError(e.message); }
  };

  return (
    <section className="card">
      <div className="row between">
        <h2>Datos fisiológicos</h2>
        <div className="row">
          {days?.length > 0 && <button className="secondary" onClick={() => { setMessage(''); loadDays(Date.now()).catch((e) => setError(e.message)); }}>Actualizar</button>}
          {!importing && <button className="secondary" onClick={() => { setImporting(true); setMessage(''); }}>Importar archivo</button>}
        </div>
      </div>

      {importing && (
        <ImportReadings
          studentId={student.id}
          onCancel={() => setImporting(false)}
          onDone={async ({ inserted, duplicates, firstMs }) => {
            setImporting(false);
            setMessage(`${inserted.toLocaleString('es-CL')} mediciones importadas`
              + (duplicates ? ` (${duplicates.toLocaleString('es-CL')} ya estaban guardadas y se omitieron).` : '.'));
            await loadDays(firstMs);
          }}
        />
      )}
      {message && <p className="ok">{message}</p>}
      {error && <p className="error">{error}</p>}

      {days === null ? <p className="muted">Cargando…</p> : days.length === 0 ? (
        !importing && <p className="muted">Aún no hay mediciones. Conecta la pulsera (arriba) o importa un archivo para ver los gráficos.</p>
      ) : (
        <>
          <div className="row filters">
            <label>Día
              <select value={day} onChange={(e) => selectDay(e.target.value, days)}>
                {days.map((d) => <option key={d.day} value={d.day}>{fmtDay(d.day)} · {d.count.toLocaleString('es-CL')} mediciones</option>)}
              </select>
            </label>
            <label>Desde<input type="time" value={fromTime} onChange={(e) => setFromTime(e.target.value)} /></label>
            <label>Hasta<input type="time" value={toTime} onChange={(e) => setToTime(e.target.value)} /></label>
          </div>
          {!validRange && <p className="error">La hora "hasta" debe ser posterior a "desde".</p>}

          {data && data.stats.count === 0 && <p className="muted">No hay mediciones en este tramo.</p>}
          {data && data.stats.count > 0 && (
            <>
              {SIGNALS.map((sig) => ({ ...sig, unit: sig.field === 'eda' && student.device?.serial?.startsWith('tcp:') ? 'mV' : sig.unit })).map((s) => (
                <div key={s.field} className="signal">
                  <div className="row between signal-head">
                    <h3>{s.title}{s.unit && <span className="muted"> · {s.unit}</span>}</h3>
                    <span className="muted small">
                      prom. {fmtNum(data.stats[`${s.field}_avg`], data.stats[`${s.field}_avg`])} · mín. {fmtNum(data.stats[`${s.field}_min`], data.stats[`${s.field}_avg`])} · máx. {fmtNum(data.stats[`${s.field}_max`], data.stats[`${s.field}_avg`])}
                    </span>
                  </div>
                  <LineChart points={data.points} field={s.field} unit={s.unit} domain={[from, to]}
                    bucketMs={data.bucket_ms} baseline={student.baseline?.[s.baseline] ?? null} />
                </div>
              ))}
              <p className="muted small">
                {data.stats.count.toLocaleString('es-CL')} mediciones en el tramo
                {data.bucket_ms > 1000 && ` (cada punto promedia ${Math.round(data.bucket_ms / 1000)} s)`}.
                La línea punteada es el baseline del estudiante.
              </p>
              <div className="row">
                <button onClick={useAsBaseline}>Usar este tramo como baseline</button>
                <button className="danger" onClick={removeRange}>Eliminar mediciones del tramo</button>
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}
