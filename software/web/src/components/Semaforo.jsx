// Indicador de estado. Usa color + forma + texto para que sea legible
// también por personas con daltonismo.
export const STATUS = {
  green: { label: 'Tranquilo' },
  yellow: { label: 'Atención' },
  red: { label: 'Intervenir' },
  calibrating: { label: 'Calibrando' },
  nodata: { label: 'Sin lectura estable' },
  offline: { label: 'Sin pulsera' },
};

// Formas dibujadas (no dependen de la fuente): círculo, triángulo, cuadrado,
// medio círculo, círculo punteado y círculo vacío.
function Icon({ status }) {
  const c = 'currentColor';
  const shapes = {
    green: <circle cx="6" cy="6" r="5" fill={c} />,
    yellow: <path d="M6 1 L11.5 11 H0.5 Z" fill={c} />,
    red: <rect x="1" y="1" width="10" height="10" fill={c} />,
    calibrating: <><circle cx="6" cy="6" r="4.5" fill="none" stroke={c} strokeWidth="1.5" /><path d="M6 1.5 A4.5 4.5 0 0 1 6 10.5 Z" fill={c} /></>,
    nodata: <circle cx="6" cy="6" r="4.5" fill="none" stroke={c} strokeWidth="1.5" strokeDasharray="2 2" />,
    offline: <circle cx="6" cy="6" r="4.5" fill="none" stroke={c} strokeWidth="1.5" />,
  };
  return <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">{shapes[status] ?? shapes.offline}</svg>;
}

// Estado que reporta la pulsera del equipo -> estado del semáforo
export const DEVICE_STATE = { VERDE: 'green', AMARILLO: 'yellow', ROJO: 'red', CALIBRANDO: 'calibrating', SIN_DATOS: 'nodata' };

export default function Semaforo({ status, showLabel = true }) {
  const s = STATUS[status] ?? STATUS.offline;
  return (
    <span className={`semaforo semaforo-${status}`} role="status" aria-label={s.label}>
      <Icon status={STATUS[status] ? status : 'offline'} />
      {showLabel && <span>{s.label}</span>}
    </span>
  );
}
