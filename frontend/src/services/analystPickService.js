import { getAuthHeaders, authFetch } from '../setupApiAuth';

async function parseJson(res, fallback) {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.message || fallback);
    err.code = data.code;
    err.status = res.status;
    throw err;
  }
  return data;
}

export async function listMyProfessionalPicks() {
  const res = await authFetch('/api/analyst-picks/mine', { headers: getAuthHeaders() });
  const data = await parseJson(res, 'Error al cargar pronósticos profesionales');
  return data.data || [];
}

export async function listAnalystProfessionalPicks(analystId) {
  const res = await authFetch(`/api/analyst-picks/analyst/${analystId}`, {
    headers: getAuthHeaders(),
  });
  const data = await parseJson(res, 'Error al cargar pronósticos profesionales');
  return data.data || [];
}

export async function publishProfessionalPick(payload) {
  const res = await authFetch('/api/analyst-picks', {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await parseJson(res, 'No se pudo publicar el pronóstico');
  return data.data;
}

export async function requestProfessionalPickVoid(pickId, reason) {
  const res = await authFetch(`/api/analyst-picks/${pickId}/void-requests`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ reason }),
  });
  const data = await parseJson(res, 'No se pudo solicitar la anulación');
  return data.data;
}

export async function getProfessionalVoidQuota() {
  const res = await authFetch('/api/analyst-picks/void-quota', { headers: getAuthHeaders() });
  const data = await parseJson(res, 'Error al cargar el cupo de anulaciones');
  return data.data;
}

export async function previewT03Notice() {
  const res = await authFetch('/api/admin/analyst-notices/t03/preview', {
    headers: getAuthHeaders(),
  });
  const data = await parseJson(res, 'Error al previsualizar el aviso');
  return data.data;
}

export async function prepareT03Notice() {
  const res = await authFetch('/api/admin/analyst-notices/t03/prepare', {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
  });
  const data = await parseJson(res, 'Error al preparar el aviso');
  return data.data;
}

export async function deliverT03NoticeLab() {
  const res = await authFetch('/api/admin/analyst-notices/t03/deliver-lab', {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
  });
  const data = await parseJson(res, 'El envío está bloqueado');
  return data.data;
}

export async function listAdminVoidRequests(status = 'pending') {
  const qs = status ? `?status=${encodeURIComponent(status)}` : '';
  const res = await authFetch(`/api/admin/analyst-picks/void-requests${qs}`, {
    headers: getAuthHeaders(),
  });
  const data = await parseJson(res, 'Error al cargar anulaciones');
  return data.data || [];
}

export async function reviewAdminVoidRequest(requestId, payload) {
  const res = await authFetch(`/api/admin/analyst-picks/void-requests/${requestId}/review`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = await parseJson(res, 'No se pudo revisar la anulación');
  return data.data;
}

export async function getAdminVoidQuota() {
  const res = await authFetch('/api/admin/analyst-picks/void-quota', {
    headers: getAuthHeaders(),
  });
  const data = await parseJson(res, 'Error al cargar el cupo');
  return data.data;
}

export async function setAdminVoidQuota(quota) {
  const res = await authFetch('/api/admin/analyst-picks/void-quota', {
    method: 'PUT',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ quota }),
  });
  const data = await parseJson(res, 'No se pudo guardar el cupo');
  return data.data;
}
