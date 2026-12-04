// Cliente mínimo para la API. La cookie de sesión (httpOnly) viaja sola.
export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function request(method, path, body) {
  const res = await fetch(`/api${path}`, {
    method,
    credentials: 'same-origin',
    headers: body ? { 'content-type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error || 'Error inesperado');
  return data;
}

export const api = {
  me: () => request('GET', '/auth/me'),
  login: (username, password) => request('POST', '/auth/login', { username, password }),
  logout: () => request('POST', '/auth/logout'),
  rooms: () => request('GET', '/rooms'),
  createRoom: (data) => request('POST', '/rooms', data),
  room: (id) => request('GET', `/rooms/${id}`),
  addStudent: (roomId, data) => request('POST', `/rooms/${roomId}/students`, data),
  student: (id) => request('GET', `/students/${id}`),
  updateStudent: (id, data) => request('PATCH', `/students/${id}`, data),
  deleteStudent: (id) => request('DELETE', `/students/${id}`),
  importReadings: (id, rows) => request('POST', `/students/${id}/readings/import`, { rows }),
  readingDays: (id) => request('GET', `/students/${id}/readings/days?tz=${-new Date().getTimezoneOffset()}`),
  readings: (id, from, to) => request('GET', `/students/${id}/readings?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`),
  deleteReadings: (id, from, to) => request('DELETE', `/students/${id}/readings?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`),
  serverInfo: () => request('GET', '/server-info'),
  device: (id) => request('GET', `/students/${id}/device`),
  registerDevice: (id, data) => request('POST', `/students/${id}/device`, data),
  removeDevice: (id) => request('DELETE', `/students/${id}/device`),
  liveReadings: (id, data) => request('POST', `/students/${id}/readings/live`, data),
  latestReading: (id) => request('GET', `/students/${id}/readings/latest`),
  tcpDevices: () => request('GET', '/tcp/devices'),
  deviceCommand: (id, command) => request('POST', `/students/${id}/device/command`, { command }),
  openAlerts: () => request('GET', '/alerts/open'),
  updateAlert: (studentId, alertId, data) => request('PATCH', `/students/${studentId}/alerts/${alertId}`, data),
  setBaseline: (id, from, to) => request('POST', `/students/${id}/baseline`, { from, to }),
};
