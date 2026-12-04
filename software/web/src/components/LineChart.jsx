import { useEffect, useRef, useState } from 'react';

// Gráfico de línea simple en SVG para una sola señal en el tiempo.
// Una señal por gráfico (sin doble eje): HR, RMSSD y EDA van en gráficos separados.

const HEIGHT = 170;
const M = { top: 12, right: 12, bottom: 24 };

const fmtTime = (ms) => new Date(ms).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const fmtTimeSec = (ms) => new Date(ms).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });

// Decimales según la magnitud: 1.220 (ADC crudo), 58,3 (RMSSD), 1,25 (µS).
export const digitsFor = (v) => (Math.abs(v) >= 100 ? 0 : Math.abs(v) >= 10 ? 1 : 2);

function niceTicks(min, max, count = 4) {
  const span = max - min || 1;
  const step = 10 ** Math.floor(Math.log10(span / count));
  const nice = [1, 2, 2.5, 5, 10].map((m) => m * step).find((s) => span / s <= count) ?? step * 10;
  const ticks = [];
  for (let v = Math.ceil(min / nice) * nice; v <= max + 1e-9; v += nice) ticks.push(+v.toFixed(6));
  return ticks;
}

function timeTicks(from, to, width) {
  const steps = [1, 2, 5, 10, 15, 30, 60, 120, 240].map((m) => m * 60000);
  const max = Math.max(2, Math.floor(width / 80));
  const step = steps.find((s) => (to - from) / s <= max) ?? steps.at(-1);
  const ticks = [];
  for (let t = Math.ceil(from / step) * step; t <= to; t += step) ticks.push(t);
  return ticks;
}

export default function LineChart({ points, field, unit, domain, baseline, bucketMs }) {
  const wrap = useRef(null);
  const [width, setWidth] = useState(600);
  const [hover, setHover] = useState(null);

  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(260, e.contentRect.width)));
    ro.observe(wrap.current);
    return () => ro.disconnect();
  }, []);

  const data = points.filter((p) => p[field] !== null);
  if (data.length === 0) {
    return <div ref={wrap} className="chart-empty muted small">Sin datos de esta señal en el tramo.</div>;
  }

  const [from, to] = domain;
  const values = data.map((p) => p[field]);
  if (baseline != null) values.push(baseline);
  let lo = Math.min(...values);
  let hi = Math.max(...values);
  const pad = (hi - lo) * 0.1 || Math.abs(hi) * 0.1 || 1;
  lo -= pad; hi += pad;

  const digits = digitsFor((lo + hi) / 2);
  const fmt = (v) => v.toLocaleString('es-CL', { maximumFractionDigits: digits, minimumFractionDigits: digits });
  const yTicks = niceTicks(lo, hi);
  // Margen izquierdo según el largo de las etiquetas del eje Y, para que no se corten.
  const left = 12 + 7 * Math.max(...yTicks.map((v) => fmt(v).length));
  const iw = width - left - M.right;
  const ih = HEIGHT - M.top - M.bottom;
  const x = (t) => left + ((t - from) / (to - from)) * iw;
  const y = (v) => M.top + (1 - (v - lo) / (hi - lo)) * ih;

  // Corta la línea donde faltan datos (más de 3 tramos seguidos sin lecturas).
  const gap = (bucketMs || 1000) * 3;
  let d = '';
  data.forEach((p, i) => {
    const jump = i === 0 || p.t - data[i - 1].t > gap;
    d += `${jump ? 'M' : 'L'}${x(p.t).toFixed(1)},${y(p[field]).toFixed(1)}`;
  });

  const onMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const t = from + ((e.clientX - rect.left - left) / iw) * (to - from);
    let best = data[0];
    for (const p of data) if (Math.abs(p.t - t) < Math.abs(best.t - t)) best = p;
    setHover(best);
  };

  return (
    <div ref={wrap} className="chart">
      <svg width={width} height={HEIGHT} onPointerMove={onMove} onPointerLeave={() => setHover(null)} role="img"
        aria-label={`Gráfico de ${field} entre ${fmtTime(from)} y ${fmtTime(to)}`}>
        {yTicks.map((v) => (
          <g key={v}>
            <line x1={left} x2={width - M.right} y1={y(v)} y2={y(v)} className="chart-grid" />
            <text x={left - 6} y={y(v)} className="chart-axis" textAnchor="end" dominantBaseline="middle">{fmt(v)}</text>
          </g>
        ))}
        {timeTicks(from, to, iw).map((t) => (
          <text key={t} x={x(t)} y={HEIGHT - 6} className="chart-axis" textAnchor="middle">{fmtTime(t)}</text>
        ))}
        {baseline != null && (
          <g>
            <line x1={left} x2={width - M.right} y1={y(baseline)} y2={y(baseline)} className="chart-baseline" />
            <text x={width - M.right - 4} y={y(baseline) - 5} className="chart-axis" textAnchor="end">baseline {fmt(baseline)}</text>
          </g>
        )}
        <path d={d} className="chart-line" />
        {hover && (
          <g>
            <line x1={x(hover.t)} x2={x(hover.t)} y1={M.top} y2={M.top + ih} className="chart-cross" />
            <circle cx={x(hover.t)} cy={y(hover[field])} r={4} className="chart-dot" />
          </g>
        )}
      </svg>
      {hover && (
        <div className="chart-tip" style={{ left: Math.min(x(hover.t) + 8, width - 140), top: M.top }}>
          <strong>{fmt(hover[field])} {unit}</strong>
          <span>{fmtTimeSec(hover.t)}</span>
        </div>
      )}
    </div>
  );
}
