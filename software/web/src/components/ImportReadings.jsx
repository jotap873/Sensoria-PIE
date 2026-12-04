import { useMemo, useState } from 'react';
import { api } from '../api.js';
import { needsStart, parseMeasurements, toAbsoluteRows } from '../csv.js';

const CHUNK = 50_000;
const LABEL = { hr: 'HR (BPM)', rmssd: 'RMSSD', eda: 'EDA' };
const MODES = {
  rel_ms: 'Milisegundos desde el inicio (millis() del ESP32)',
  rel_s: 'Segundos desde el inicio',
  epoch_ms: 'Fecha Unix en milisegundos',
  epoch_s: 'Fecha Unix en segundos',
};

const pad = (n) => String(n).padStart(2, '0');
const toLocalInput = (ms) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
};
const toLocalDate = (ms) => toLocalInput(ms).slice(0, 10);
const fmt = (ms) => new Date(ms).toLocaleString('es-CL');

export default function ImportReadings({ studentId, onDone, onCancel }) {
  const [file, setFile] = useState(null);
  const [parsed, setParsed] = useState(null);
  const [mode, setMode] = useState('rel_ms');
  const [start, setStart] = useState('');
  const [error, setError] = useState('');
  const [progress, setProgress] = useState(null);

  const choose = async (e) => {
    const f = e.target.files[0];
    setError(''); setParsed(null); setFile(f ?? null);
    if (!f) return;
    try {
      const p = parseMeasurements(await f.text());
      const m = p.numberMode ?? 'rel_ms';
      setParsed(p);
      setMode(m);
      if (p.timeKind === 'timeofday') {
        setStart(toLocalDate(f.lastModified));
      } else {
        // Sugerencia: el archivo se guardó al terminar la medición.
        const span = (p.rows.at(-1).t - p.rows[0].t) * (m === 'rel_s' ? 1000 : 1);
        setStart(toLocalInput(f.lastModified - Math.max(0, span)));
      }
    } catch (err) {
      setError(err.message);
    }
  };

  const askStart = parsed && needsStart(parsed, mode);
  const startMs = parsed?.timeKind === 'timeofday'
    ? new Date(`${start}T00:00:00`).getTime()
    : new Date(start).getTime();

  const rows = useMemo(() => {
    if (!parsed || (askStart && !Number.isFinite(startMs))) return null;
    return toAbsoluteRows(parsed, { numberMode: mode, start: startMs });
  }, [parsed, mode, startMs, askStart]);

  const save = async () => {
    setError('');
    try {
      let inserted = 0;
      let duplicates = 0;
      for (let i = 0; i < rows.length; i += CHUNK) {
        setProgress(i / rows.length);
        const r = await api.importReadings(studentId, rows.slice(i, i + CHUNK));
        inserted += r.inserted;
        duplicates += r.duplicates;
      }
      setProgress(null);
      onDone({ inserted, duplicates, firstMs: rows[0][0] });
    } catch (err) {
      setProgress(null);
      setError(err.message);
    }
  };

  return (
    <div className="card stack import">
      <h3>Importar mediciones desde un archivo</h3>
      <p className="muted small">
        Archivo .csv o .txt con una columna de tiempo y al menos una de HR, RMSSD o EDA.{' '}
        <a href="/ejemplo_mediciones.csv" download>Descargar archivo de ejemplo</a>
      </p>
      <input type="file" accept=".csv,.txt,text/csv,text/plain" onChange={choose} />

      {parsed && (
        <>
          <dl className="facts">
            <dt>Filas válidas</dt><dd>{parsed.rows.length.toLocaleString('es-CL')}{parsed.skipped > 0 && <span className="muted"> ({parsed.skipped} líneas ignoradas)</span>}</dd>
            <dt>Señales</dt><dd>{parsed.fields.map((f) => LABEL[f]).join(', ')}</dd>
            {!parsed.hasHeader && <><dt>Columnas</dt><dd className="muted">Sin encabezado: se asumió el orden tiempo, HR, RMSSD, EDA</dd></>}
          </dl>

          {parsed.timeKind === 'number' && (
            <label>La columna de tiempo está en
              <select value={mode} onChange={(e) => setMode(e.target.value)}>
                {Object.entries(MODES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
          )}
          {askStart && (
            <label>
              {parsed.timeKind === 'timeofday' ? 'Día de la medición' : 'Fecha y hora en que empezó la medición'}
              <input type={parsed.timeKind === 'timeofday' ? 'date' : 'datetime-local'} step="1" value={start}
                onChange={(e) => setStart(e.target.value)} required />
            </label>
          )}

          {rows && (
            <>
              <p className="small">
                Se guardarán <strong>{rows.length.toLocaleString('es-CL')}</strong> mediciones entre{' '}
                <strong>{fmt(rows[0][0])}</strong> y <strong>{fmt(rows.at(-1)[0])}</strong>{' '}
                ({Math.round((rows.at(-1)[0] - rows[0][0]) / 60000)} min).
              </p>
              <table className="preview">
                <thead><tr><th>Hora</th><th>HR</th><th>RMSSD</th><th>EDA</th></tr></thead>
                <tbody>
                  {rows.slice(0, 5).map((r, i) => (
                    <tr key={i}><td>{new Date(r[0]).toLocaleTimeString('es-CL')}</td>
                      {r.slice(1).map((v, j) => <td key={j}>{v ?? '—'}</td>)}</tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </>
      )}

      {error && <p className="error">{error}</p>}
      <div className="row">
        <button onClick={save} disabled={!rows || progress !== null}>
          {progress !== null ? `Guardando… ${Math.round(progress * 100)}%` : 'Guardar mediciones'}
        </button>
        <button className="secondary" onClick={onCancel}>Cancelar</button>
      </div>
      {file && !parsed && !error && <p className="muted">Leyendo archivo…</p>}
    </div>
  );
}
