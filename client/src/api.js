export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5002/api';

export function apiUrl(path) {
  return `${API_BASE_URL}${path}`;
}

export function authHeaders(json = false) {
  const headers = { Authorization: `Bearer ${localStorage.getItem('transport_token') || ''}` };
  if (json) headers['Content-Type'] = 'application/json';
  return headers;
}
