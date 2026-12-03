// Talks to our back end. In development, Vite forwards '/api/...' to
// http://localhost:3001 (see vite.config.js), so both must be running.
// The login cookie is sent automatically with every request.

async function request(method, path, body) {
  const response = await fetch(path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    // error.status = 401, 404 ...; error.code = 'WRONG_LOGIN', 'BAD_KEY' ...
    const error = new Error(`Request failed: ${response.status}`);
    error.status = response.status;
    error.code = data.error;
    throw error;
  }
  return data;
}

// Read something:  await getJson('/api/venues?date=2026-12-04')
export function getJson(path) {
  return request('GET', path);
}

// Send something:  await sendJson('POST', '/api/admin/login', { email, password })
export function sendJson(method, path, body) {
  return request(method, path, body);
}
