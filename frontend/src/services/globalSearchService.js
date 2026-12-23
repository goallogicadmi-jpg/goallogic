import { resolveApiUrl } from '../config/apiBase.js';

export async function fetchGlobalSearch(query, signal) {
  const trimmed = String(query || '').trim();
  if (trimmed.length < 2) {
    return { query: trimmed, categories: [] };
  }

  const params = new URLSearchParams({ q: trimmed });
  const response = await fetch(resolveApiUrl(`/api/global-search?${params.toString()}`), { signal });

  if (!response.ok) {
    throw new Error('No se pudo completar la búsqueda');
  }

  const contentType = String(response.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('application/json')) {
    throw new Error('La búsqueda recibió una respuesta no JSON');
  }

  try {
    return await response.json();
  } catch (_err) {
    throw new Error('La búsqueda recibió una respuesta no JSON');
  }
}
