// One helper for every call to the back end.
// Example: const data = await api('/bookings', { method: 'POST', body: { pitchId: 1, startsAt } })
// The sign-in cookie is sent automatically, because the API is on the same address (see vite.config.js).
export async function api(path, { method = 'GET', body } = {}) {
  let response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      credentials: 'same-origin',
      // The back end only accepts JSON for requests that change data.
      headers: method === 'GET' ? {} : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "Can't reach FushaGo. Check your internet connection and try again.");
  }

  if (response.status === 204) return null;

  let data = null;
  try {
    data = await response.json();
  } catch {
    // no JSON in the answer
  }

  if (!response.ok) {
    throw new ApiError(response.status, data?.error || 'Something went wrong. Please try again.');
  }
  return data;
}

// An error that also remembers the HTTP status (401, 409, ...).
export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
