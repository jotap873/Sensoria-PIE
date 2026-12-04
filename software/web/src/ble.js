// Conexión con las pulseras por Bluetooth Low Energy (Web Bluetooth).
//
// Protocolo (debe coincidir con firmware/alternativa_bluetooth/sensoria_ble):
//   - Nombre del dispositivo: empieza con "Sensoria"
//   - Servicio propio SERVICE_UUID con la característica MEASUREMENT_UUID (notify):
//     texto UTF-8 "hr,rmssd,eda", ej. "92.0,58.3,1210" (un valor vacío = sin dato)
//   - Servicio estándar de batería (0x180F) opcional
//
// Las conexiones viven en este módulo (no en una página), así que siguen activas
// mientras el docente navega por la app. Se pierden si se recarga o cierra la pestaña.

import { useSyncExternalStore } from 'react';
import { api } from './api.js';

export const SERVICE_UUID = 'b7a10001-6a2c-4c1e-9f5e-5e9a0e1d0001';
export const MEASUREMENT_UUID = 'b7a10002-6a2c-4c1e-9f5e-5e9a0e1d0001';
export const NAME_PREFIX = 'Sensoria';

const SEND_EVERY_MS = 1000;
const MAX_BUFFER = 600;
const MAX_BACKOFF_MS = 30_000;

export const bleSupported = typeof navigator !== 'undefined' && !!navigator.bluetooth && window.isSecureContext;

const connections = new Map(); // studentId -> estado
const listeners = new Set();
let snapshot = {};

function emit() {
  snapshot = Object.fromEntries([...connections].map(([id, c]) => [id, {
    name: c.name, status: c.status, last: c.last, battery: c.battery, error: c.error, pending: c.buffer.length,
  }]));
  listeners.forEach((l) => l());
}

function update(studentId, patch) {
  const c = connections.get(studentId);
  if (!c) return;
  Object.assign(c, patch);
  emit();
}

export function parseMeasurement(text) {
  const [hr, rmssd, eda] = text.trim().split(',').map((v) => {
    const n = Number(v);
    return v.trim() === '' || !Number.isFinite(n) ? null : n;
  });
  return { hr: hr ?? null, rmssd: rmssd ?? null, eda: eda ?? null };
}

// Debe llamarse desde un clic (el navegador lo exige para mostrar la lista de pulseras).
export async function connectBle(studentId) {
  const device = await navigator.bluetooth.requestDevice({
    filters: [{ namePrefix: NAME_PREFIX }, { services: [SERVICE_UUID] }],
    optionalServices: [SERVICE_UUID, 'battery_service'],
  });
  disconnectBle(studentId);
  await api.registerDevice(studentId, { transport: 'ble', serial: device.name || device.id });

  const c = {
    device, name: device.name || 'Pulsera', status: 'connecting', last: null, battery: null, error: '',
    buffer: [], manual: false, backoff: 1000, connecting: false, retryTimer: null,
  };
  c.onValue = (e) => {
    const m = parseMeasurement(new TextDecoder().decode(e.target.value));
    if (m.hr === null && m.rmssd === null && m.eda === null) return;
    c.buffer.push({ ...m, at: Date.now() });
    if (c.buffer.length > MAX_BUFFER) c.buffer.shift();
    update(studentId, { last: { ...m, at: Date.now() } });
  };
  c.onBattery = (e) => update(studentId, { battery: e.target.value.getUint8(0) });
  c.sendTimer = setInterval(() => flush(studentId), SEND_EVERY_MS);
  connections.set(studentId, c);
  device.addEventListener('gattserverdisconnected', () => scheduleReconnect(studentId));
  emit();
  if (!(await openGatt(c))) scheduleReconnect(studentId);
}

async function openGatt(c) {
  c.connecting = true;
  try {
    const server = await c.device.gatt.connect();
    const service = await server.getPrimaryService(SERVICE_UUID);
    const ch = await service.getCharacteristic(MEASUREMENT_UUID);
    ch.removeEventListener('characteristicvaluechanged', c.onValue); // evita duplicar al reconectar
    ch.addEventListener('characteristicvaluechanged', c.onValue);
    await ch.startNotifications();
    await readBattery(c, server);
    c.backoff = 1000;
    Object.assign(c, { status: 'connected', error: '' });
    return true;
  } catch (err) {
    c.error = err.message;
    return false;
  } finally {
    c.connecting = false;
    emit();
  }
}

async function readBattery(c, server) {
  try {
    const svc = await server.getPrimaryService('battery_service');
    const ch = await svc.getCharacteristic('battery_level');
    c.battery = (await ch.readValue()).getUint8(0);
    try {
      ch.removeEventListener('characteristicvaluechanged', c.onBattery);
      ch.addEventListener('characteristicvaluechanged', c.onBattery);
      await ch.startNotifications();
    } catch { /* la pulsera no notifica batería; basta con la lectura inicial */ }
  } catch { /* la pulsera no tiene servicio de batería */ }
}

// Reconexión automática con espera creciente (1 s, 2 s, 4 s… hasta 30 s).
function scheduleReconnect(studentId) {
  const c = connections.get(studentId);
  if (!c || c.manual || c.connecting || c.retryTimer) return;
  update(studentId, { status: 'reconnecting' });
  c.retryTimer = setTimeout(async () => {
    c.retryTimer = null;
    if (c.manual) return;
    if (!(await openGatt(c))) {
      c.backoff = Math.min(c.backoff * 2, MAX_BACKOFF_MS);
      scheduleReconnect(studentId);
    }
  }, c.backoff);
}

async function flush(studentId) {
  const c = connections.get(studentId);
  if (!c || c.buffer.length === 0 || c.sending) return;
  const batch = c.buffer.splice(0, c.buffer.length);
  c.sending = true;
  try {
    const now = Date.now();
    await api.liveReadings(studentId, {
      readings: batch.map(({ at, ...m }) => ({ ...m, ago_ms: now - at })),
      battery: c.battery,
    });
  } catch {
    // Sin conexión con el servidor: se guardan para el próximo envío (hasta MAX_BUFFER).
    const room = MAX_BUFFER - c.buffer.length;
    if (room > 0) c.buffer.unshift(...batch.slice(-room));
  } finally {
    c.sending = false;
    emit();
  }
}

export function disconnectBle(studentId) {
  const c = connections.get(studentId);
  if (!c) return;
  c.manual = true;
  clearInterval(c.sendTimer);
  clearTimeout(c.retryTimer);
  flush(studentId);
  try { c.device.gatt.disconnect(); } catch { /* ya estaba desconectada */ }
  connections.delete(studentId);
  emit();
}

export const activeBleCount = () => connections.size;

export function useBle() {
  return useSyncExternalStore(
    (l) => { listeners.add(l); return () => listeners.delete(l); },
    () => snapshot,
  );
}

// Avisar antes de cerrar o recargar la pestaña si hay pulseras conectadas.
if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', (e) => {
    if (connections.size > 0) { e.preventDefault(); e.returnValue = ''; }
  });
}
