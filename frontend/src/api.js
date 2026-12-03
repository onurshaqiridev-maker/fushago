// Talks to our back end. In development, Vite forwards '/api/...' to
// http://localhost:3001 (see vite.config.js), so both must be running.

export async function getJson(path) {
  const response = await fetch(path);
  if (!response.ok) {
    const error = new Error(`Request failed: ${response.status}`);
    error.status = response.status;
    throw error;
  }
  return response.json();
}
