// Lectura de archivos de mediciones (CSV / TXT) exportados desde la pulsera,
// el Monitor Serie de Arduino o Excel. Se procesa en el navegador para poder
// mostrar una vista previa antes de guardar.

const ALIASES = {
  time: ['timestamp', 'fecha_hora', 'fechahora', 'datetime', 'fecha', 'tiempo', 'time', 'hora', 'millis', 'ms', 'ts', 't', 'segundos', 'seconds', 'seg', 's'],
  hr: ['hr', 'bpm', 'fc', 'heart_rate', 'heartrate', 'frecuencia_cardiaca', 'frecuencia', 'pulso'],
  rmssd: ['rmssd', 'hrv'],
  eda: ['eda', 'gsr', 'scl', 'conductancia'],
};

// Si el archivo no trae encabezado se asume este orden de columnas.
export const DEFAULT_ORDER = ['time', 'hr', 'rmssd', 'eda'];

// Prefijo que agrega el Monitor Serie de Arduino con "Mostrar marca temporal": "10:15:02.123 -> "
const ARDUINO_PREFIX = /^\s*\d{1,2}:\d{2}:\d{2}\.\d{3}\s*->\s*/;

const normalize = (h) => h.trim().toLowerCase()
  .normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

function matchHeader(header) {
  const h = normalize(header);
  for (const [field, aliases] of Object.entries(ALIASES)) {
    // Exacto ("hr") o con sufijo de unidad ("hr_bpm", "tiempo_ms", "eda_us").
    if (aliases.some((a) => h === a || (a.length > 1 && h.startsWith(`${a}_`)))) return field;
  }
  return null;
}

function detectDelimiter(line) {
  const counts = { ';': 0, '\t': 0, ',': 0 };
  for (const ch of line) if (ch in counts) counts[ch]++;
  if (counts[';'] > 0) return ';'; // Excel en español: ";" y coma decimal
  if (counts['\t'] > 0) return '\t';
  return ',';
}

function parseNumber(raw, decimalComma) {
  let s = raw.trim().replace(/^"|"$/g, '');
  if (!s || /^(nan|null|-|na)$/i.test(s)) return null;
  if (decimalComma) s = s.replace(',', '.');
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

// Devuelve { kind, value }:
//   'number'    -> número (millis(), segundos o época Unix)
//   'datetime'  -> fecha y hora completas (ms desde época, hora local)
//   'timeofday' -> solo hora del día (ms desde medianoche)
function parseTime(raw, decimalComma) {
  const s = raw.trim().replace(/^"|"$/g, '');
  const n = parseNumber(s, decimalComma);
  if (n !== null) return { kind: 'number', value: n };

  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?(Z|[+-]\d{2}:?\d{2})?$/);
  if (m) {
    const v = m[8] ? Date.parse(s.replace(' ', 'T')) : new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0), +(m[7] || '0').padEnd(3, '0').slice(0, 3)).getTime();
    return Number.isFinite(v) ? { kind: 'datetime', value: v } : null;
  }
  m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})[ T](\d{1,2}):(\d{2})(?::(\d{2})(?:[.,](\d+))?)?$/);
  if (m) {
    return { kind: 'datetime', value: new Date(+m[3], m[2] - 1, +m[1], +m[4], +m[5], +(m[6] || 0), +(m[7] || '0').padEnd(3, '0').slice(0, 3)).getTime() };
  }
  m = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2})(?:[.,](\d+))?)?$/);
  if (m) {
    return { kind: 'timeofday', value: ((+m[1] * 60 + +m[2]) * 60 + +(m[3] || 0)) * 1000 + +(m[4] || '0').padEnd(3, '0').slice(0, 3) };
  }
  return null;
}

export function parseMeasurements(text) {
  const all = text.replace(/^\uFEFF/, '').split(/\r?\n/).map((l) => l.replace(ARDUINO_PREFIX, '')).filter((l) => l.trim());
  // Se ignoran los mensajes de texto que el programa imprime antes de los datos ("Sensor iniciado", etc.).
  const lines = all.slice(Math.max(0, all.findIndex((l) => /[,;\t]/.test(l))));
  if (lines.length === 0) throw new Error('El archivo está vacío');

  const delimiter = detectDelimiter(lines[0]);
  const decimalComma = delimiter !== ',';
  const split = (l) => l.split(delimiter);

  const first = split(lines[0]);
  const hasHeader = first.some((c) => parseTime(c, decimalComma) === null && c.trim() !== '' && !/^(nan|null|-|na)$/i.test(c.trim()));
  let columns; // índice de columna -> campo
  if (hasHeader) {
    columns = first.map(matchHeader);
  } else {
    columns = first.map((_, i) => DEFAULT_ORDER[i] ?? null);
  }
  const idx = Object.fromEntries(['time', 'hr', 'rmssd', 'eda'].map((f) => [f, columns.indexOf(f)]));
  if (idx.time < 0) throw new Error('No se encontró una columna de tiempo (por ejemplo "tiempo_ms", "timestamp" o "hora")');
  if (idx.hr < 0 && idx.rmssd < 0 && idx.eda < 0) {
    throw new Error('No se encontraron columnas de datos (HR/BPM, RMSSD o EDA/GSR)');
  }

  const rows = [];
  let skipped = 0;
  let timeKind = null;
  for (const line of lines.slice(hasHeader ? 1 : 0)) {
    const cells = split(line);
    const t = cells[idx.time] !== undefined ? parseTime(cells[idx.time], decimalComma) : null;
    const get = (f) => (idx[f] >= 0 && cells[idx[f]] !== undefined ? parseNumber(cells[idx[f]], decimalComma) : null);
    const row = { t: t?.value, hr: get('hr'), rmssd: get('rmssd'), eda: get('eda') };
    if (!t || (timeKind && t.kind !== timeKind) || (row.hr === null && row.rmssd === null && row.eda === null)) {
      skipped++; // líneas de texto del programa, filas incompletas, etc.
      continue;
    }
    timeKind ??= t.kind;
    rows.push(row);
  }
  if (rows.length === 0) throw new Error('No se encontraron filas con datos válidos');

  const timeHeader = hasHeader ? normalize(first[idx.time]) : 'tiempo_ms';
  return {
    rows,
    skipped,
    hasHeader,
    fields: ['hr', 'rmssd', 'eda'].filter((f) => idx[f] >= 0),
    timeKind,
    numberMode: timeKind === 'number' ? guessNumberMode(rows, timeHeader) : null,
  };
}

// Cómo interpretar una columna de tiempo numérica.
//   'epoch_ms' / 'epoch_s' -> fecha absoluta (Unix)
//   'rel_ms' / 'rel_s'     -> tiempo desde el inicio de la medición (ej. millis() del ESP32)
function guessNumberMode(rows, header) {
  const v = rows[0].t;
  if (v > 1e12) return 'epoch_ms';
  if (v > 1e9) return 'epoch_s';
  if (/(^|_)(s|seg|segundos|seconds)$/.test(header)) return 'rel_s';
  return 'rel_ms';
}

// Convierte las filas a [timestamp_ms, hr, rmssd, eda] con fecha absoluta.
//   start: ms de la fecha/hora de inicio (para tiempos relativos) o de la medianoche del día (para 'timeofday').
export function toAbsoluteRows(parsed, { numberMode, start }) {
  const { rows, timeKind } = parsed;
  let toMs;
  if (timeKind === 'datetime') toMs = (t) => t;
  else if (timeKind === 'timeofday') toMs = (t) => start + t;
  else if (numberMode === 'epoch_ms') toMs = (t) => t;
  else if (numberMode === 'epoch_s') toMs = (t) => t * 1000;
  else {
    const t0 = rows[0].t;
    const factor = numberMode === 'rel_s' ? 1000 : 1;
    toMs = (t) => start + (t - t0) * factor;
  }
  return rows.map((r) => [Math.round(toMs(r.t)), r.hr, r.rmssd, r.eda]);
}

export function needsStart(parsed, numberMode) {
  return parsed.timeKind === 'timeofday' || (parsed.timeKind === 'number' && numberMode.startsWith('rel'));
}
