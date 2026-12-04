import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { bleSupported, connectBle, disconnectBle, useBle } from '../ble.js';
import Semaforo, { DEVICE_STATE } from './Semaforo.jsx';

const ONLINE_MS = 30_000;
const POLL_MS = 3000;
// Meta de la calibración (CALIB_PARES_NECESARIOS en sketch_PPG_v2.ino). Recomendado: 60 (~1 min).
// Si la pulsera aún usa 120 y supera los 60 pares, la barra pasa a medir contra 120.
const metaCalibracion = (pares) => ((pares ?? 0) > 60 ? 120 : 60);

const ago = (ms) => {
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
  if (s < 60) return `hace ${s} s`;
  if (s < 3600) return `hace ${Math.round(s / 60)} min`;
  return new Date(ms).toLocaleString('es-CL');
};
const val = (v, d = 0) => (v == null ? '—' : v.toLocaleString('es-CL', { maximumFractionDigits: d }));
const label = (id) => (id.startsWith('ip:') ? `Pulsera en ${id.slice(3)}` : id);

const BLE_STATUS = {
  connecting: 'Conectando…',
  connected: 'Conectada',
  reconnecting: 'Se perdió la señal, reconectando…',
};

export default function DeviceCard({ student }) {
  const ble = useBle()[student.id];
  const [device, setDevice] = useState(null);
  const [loaded, setLoaded] = useState(false);
  const [latest, setLatest] = useState(null);
  const [mode, setMode] = useState(null); // 'pair' | 'token'
  const [setup, setSetup] = useState(null); // { token, urls }
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const poll = useCallback(async () => {
    const r = await api.latestReading(student.id);
    setDevice(r.device);
    setLatest(r.reading);
    setLoaded(true);
  }, [student.id]);

  useEffect(() => {
    poll().catch(() => {});
    const t = setInterval(() => poll().catch(() => {}), POLL_MS);
    return () => clearInterval(t);
  }, [poll]);

  const run = (fn) => async () => {
    setError(''); setNotice(''); setBusy(true);
    try { await fn(); } catch (e) {
      // Cerrar la ventana de selección de Bluetooth no es un error.
      if (e.name !== 'NotFoundError') setError(e.message);
    } finally { setBusy(false); poll().catch(() => {}); }
  };

  const connectBluetooth = run(async () => { setMode(null); await connectBle(student.id); });
  const setupToken = run(async () => {
    disconnectBle(student.id);
    const [dev, info] = await Promise.all([api.registerDevice(student.id, { transport: 'wifi' }), api.serverInfo()]);
    setSetup({ token: dev.token, urls: info.urls });
    setMode('token');
  });
  const assignTcp = (id) => run(async () => {
    disconnectBle(student.id);
    await api.registerDevice(student.id, { transport: 'tcp', serial: id });
    setMode(null);
  })();
  const command = (cmd, msg) => run(async () => {
    await api.deviceCommand(student.id, cmd);
    setNotice(msg);
  });
  const remove = run(async () => {
    if (!confirm('¿Quitar la pulsera de este estudiante? Las mediciones ya guardadas se mantienen.')) return;
    disconnectBle(student.id);
    await api.removeDevice(student.id);
    setSetup(null); setMode(null);
  });

  const lastSeen = device?.last_seen_at ? Date.parse(device.last_seen_at) : null;
  const recent = lastSeen && Date.now() - lastSeen < ONLINE_MS;
  const online = device?.kind === 'tcp' ? device.connected && recent : ble?.status === 'connected' || recent;
  const battery = ble?.battery ?? device?.battery_pct;
  const live = ble?.last ?? (latest && { ...latest, at: Date.parse(latest.ts) });
  const info = device?.info;

  if (!loaded) return <section className="card"><h2>Pulsera</h2><p className="muted">Cargando…</p></section>;

  return (
    <section className="card">
      <div className="row between">
        <h2>Pulsera</h2>
        {device && <span className={`conn ${online ? 'conn-on' : 'conn-off'}`}>{online ? '● En línea' : '○ Sin señal'}</span>}
      </div>

      {!device && !mode && <p className="muted">Sin pulsera asignada.</p>}

      {device && (
        <dl className="facts">
          <dt>Pulsera</dt>
          <dd>{device.kind === 'tcp' ? `${label(device.serial)} · WiFi` : device.kind === 'ble' ? `${device.serial} · Bluetooth` : `${device.serial} · envío con token`}</dd>
          {device.kind === 'ble' && (
            <><dt>Estado</dt><dd>{ble ? BLE_STATUS[ble.status] ?? 'Conectando…' : 'No conectada en este navegador'}</dd></>
          )}
          {device.kind === 'tcp' && online && device.state && (
            <><dt>Estado</dt><dd><Semaforo status={DEVICE_STATE[device.state] ?? 'nodata'} /></dd></>
          )}
          {device.kind !== 'tcp' && <><dt>Batería</dt><dd>{battery != null ? `${battery}%` : '—'}</dd></>}
          <dt>Última señal</dt><dd>{lastSeen ? ago(lastSeen) : 'Nunca'}</dd>
        </dl>
      )}

      {device?.kind === 'tcp' && online && info && (
        <>
          {device.state === 'CALIBRANDO' && (
            <div className="stack small" style={{ margin: '0.75rem 0' }}>
              <span>Calibrando la línea base: el estudiante debe estar quieto y respirando normal (1 a 2 minutos).</span>
              <div className="progress"><span style={{ width: `${Math.min(100, (info.calib_pares ?? 0) / metaCalibracion(info.calib_pares) * 100)}%` }} /></div>
              <span className="muted">{val(info.calib_pares)} de {metaCalibracion(info.calib_pares)} latidos válidos · calidad de señal {val(info.calidad)}%</span>
            </div>
          )}
          {device.state === 'SIN_DATOS' && (
            <p className="small muted">La pulsera no logra una lectura estable. Revisar que esté firme y que la mano no se mueva.</p>
          )}
          <dl className="facts small">
            <dt>Calidad de señal</dt><dd>{val(info.calidad)}%</dd>
            {info.estres != null && device.state !== 'CALIBRANDO' && <><dt>Nivel de estrés</dt><dd>{val(info.estres)} / 100 <span className="muted">(amarillo ≥ 35, rojo ≥ 65)</span></dd></>}
            {info.rmssd_basal && <><dt>Línea base</dt><dd>RMSSD {val(info.rmssd_basal, 1)} ms{info.eda_basal ? ` · EDA ${val(info.eda_basal)} mV` : ''}</dd></>}
            {info.cambio_rmssd != null && info.rmssd_basal && <><dt>RMSSD vs. base</dt><dd>{info.cambio_rmssd > 0 ? '+' : ''}{val(info.cambio_rmssd)}%</dd></>}
          </dl>
        </>
      )}

      {device && live && Date.now() - live.at < 10 * 60_000 && (
        <div className="live">
          <div><span className="muted small">HR</span><strong>{val(live.hr)}</strong><span className="muted small">lpm</span></div>
          <div><span className="muted small">RMSSD</span><strong>{val(live.rmssd, 1)}</strong><span className="muted small">ms</span></div>
          <div><span className="muted small">EDA</span><strong>{val(live.eda)}</strong><span className="muted small">{device.kind === 'tcp' ? 'mV' : ' '}</span></div>
        </div>
      )}

      {notice && <p className="ok">{notice}</p>}

      {mode === 'pair' && <PairPanel student={student} onAssign={assignTcp} onCancel={() => setMode(null)} busy={busy} />}

      {mode === 'token' && setup && (
        <div className="card stack setup">
          <h3>Enviar datos con un token</h3>
          <p className="small">
            Para enviar mediciones desde Python (<code>herramientas/enviar_a_app.py</code>) o desde el programa
            <code>firmware/alternativa_bluetooth/sensoria_ble</code>. <strong>El token se muestra solo esta vez.</strong>
          </p>
          <pre className="code">{`URL_APP = "${setup.urls[0] ?? 'http://localhost:3001/api/ingest'}"
TOKEN = "${setup.token}"`}</pre>
          <div className="row">
            <button className="secondary" onClick={() => navigator.clipboard?.writeText(setup.token)}>Copiar token</button>
            <button className="secondary" onClick={() => setMode(null)}>Listo</button>
          </div>
        </div>
      )}

      {error && <p className="error">{error}</p>}

      <div className="row">
        {!mode && (!device || device.kind === 'tcp') && (
          <button className={device ? 'secondary' : ''} onClick={() => { setError(''); setMode('pair'); }} disabled={busy}>
            {device ? 'Cambiar pulsera' : 'Conectar pulsera WiFi'}
          </button>
        )}
        {device?.kind === 'tcp' && online && (
          <>
            <button className="secondary" disabled={busy}
              onClick={command('CALIBRAR', 'Se pidió recalibrar. La pulsera medirá de nuevo la línea base (1 a 2 min en reposo).')}>
              Calibrar de nuevo
            </button>
            <button className="secondary" disabled={busy}
              onClick={() => confirm('¿La pulsera la tiene ahora otro estudiante? Se borrará la línea base y se calibrará de nuevo.') &&
                command('NUEVO', 'Listo: la pulsera calibrará en cuanto detecte pulso estable.')()}>
              Se la puso otro estudiante
            </button>
          </>
        )}
        {!mode && (!device || device.kind === 'ble') && (!ble || ble.status !== 'connected') && (
          <button className="secondary" onClick={connectBluetooth} disabled={busy || !bleSupported}>
            {device?.kind === 'ble' ? 'Volver a conectar por Bluetooth' : 'Conectar por Bluetooth'}
          </button>
        )}
        {ble && <button className="secondary" onClick={() => disconnectBle(student.id)}>Desconectar</button>}
        {device?.kind === 'token' && !mode && (
          <button className="secondary" onClick={setupToken} disabled={busy}>Generar nuevo token</button>
        )}
        {device && <button className="danger" onClick={remove} disabled={busy}>Quitar pulsera</button>}
      </div>
      {!device && !mode && (
        <p className="small"><button className="link-btn" onClick={setupToken} disabled={busy}>Otra forma: enviar datos desde Python (token)</button></p>
      )}
    </section>
  );
}

// Lista de pulseras del equipo que se están conectando al computador, para asignar una.
function PairPanel({ student, onAssign, onCancel, busy }) {
  const [list, setList] = useState(null);
  const [info, setInfo] = useState(null);

  useEffect(() => {
    const load = () => api.tcpDevices().then(setList).catch(() => {});
    load();
    api.serverInfo().then(setInfo).catch(() => {});
    const t = setInterval(load, 2000);
    return () => clearInterval(t);
  }, []);

  return (
    <div className="card stack setup">
      <h3>Conectar la pulsera WiFi</h3>
      {info && !info.tcp_port && (
        <p className="error small">
          La app no pudo abrir el puerto de la pulsera (probablemente el receptor de Spyder lo está usando).
          Cierra ese programa y vuelve a iniciar la app.
        </p>
      )}
      {list === null ? <p className="muted">Buscando…</p> : list.length === 0 ? (
        <>
          <p className="small"><strong>Esperando pulseras…</strong> Para que aparezca aquí:</p>
          <ol className="small">
            <li>En el código del ESP32 (<code>sketch_PPG_v2.ino</code>), revisa que diga:
              <pre className="code">{`const char* serverIP = "${info?.addresses?.[0] ?? 'IP_DE_ESTE_COMPUTADOR'}";
const int serverPort = ${info?.tcp_port ?? 5000};`}</pre>
              {info?.addresses?.length > 1 && <span className="muted">Si no funciona, prueba con: {info.addresses.slice(1).join(', ')}</span>}
            </li>
            <li>El ESP32 y este computador deben estar en la misma red WiFi.</li>
            <li>Enciende la pulsera. Aparecerá aquí en unos segundos.</li>
          </ol>
          <p className="muted small">
            ¿No aparece? En Windows, la primera vez que abres la app sale un aviso del Firewall: hay que
            <strong> permitir</strong> el acceso a Node.js en redes privadas.
          </p>
        </>
      ) : (
        <ul className="pair-list">
          {list.map((d) => (
            <li key={d.id}>
              <span>
                <strong>{label(d.id)}</strong>{' '}
                <span className="muted small">
                  · {d.connected ? 'conectada' : 'desconectada'} · {d.values.estado ?? '—'}
                  {d.values.bpm ? ` · ${Math.round(d.values.bpm)} lpm` : ''} · {ago(d.last_seen)}
                </span>
                {d.assigned_to && (
                  <span className="small muted"><br />
                    {d.assigned_to.id === student.id ? 'Ya asignada a este estudiante'
                      : d.assigned_to.other ? 'Asignada a un estudiante de otra sala'
                      : `Asignada a ${d.assigned_to.first_name} ${d.assigned_to.last_name}`}
                  </span>
                )}
              </span>
              {d.assigned_to?.id !== student.id && (
                <button onClick={() => onAssign(d.id)} disabled={busy}>Asignar a {student.first_name}</button>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="row"><button className="secondary" onClick={onCancel}>Cancelar</button></div>
    </div>
  );
}
