import { useEffect, useState } from 'react';
import {
  getAdminVoidQuota,
  listAdminVoidRequests,
  reviewAdminVoidRequest,
  setAdminVoidQuota,
} from '../../../../services/analystPickService';

export default function AnalystAdminVoids() {
  const [rows, setRows] = useState([]);
  const [quota, setQuota] = useState({ configured: false, quota: null });
  const [quotaInput, setQuotaInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function load() {
    setLoading(true);
    setError('');
    try {
      const [requests, quotaInfo] = await Promise.all([
        listAdminVoidRequests('pending'),
        getAdminVoidQuota(),
      ]);
      setRows(requests);
      setQuota(quotaInfo);
      setQuotaInput(quotaInfo.configured ? String(quotaInfo.quota) : '');
    } catch (err) {
      setError(err.message || 'No se pudieron cargar las anulaciones');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function handleQuotaSave(event) {
    event.preventDefault();
    try {
      const next = quotaInput === '' ? null : Number(quotaInput);
      const saved = await setAdminVoidQuota(next);
      setQuota(saved);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleReview(requestId, decision) {
    const reviewNote = window.prompt('Nota de revisión (opcional):') || '';
    try {
      await reviewAdminVoidRequest(requestId, { decision, reviewNote });
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  if (loading) return <p>Cargando anulaciones…</p>;

  return (
    <div className="analyst-admin-voids">
      {error ? <div className="admin-error">{error}</div> : null}
      <form className="admin-panel-card" onSubmit={handleQuotaSave}>
        <h3>Cupo mensual de anulaciones</h3>
        <p>
          El número definitivo aún no está aprobado. Si el cupo no está configurado, las solicitudes
          quedan bloqueadas.
        </p>
        <label>
          Cupo configurable
          <input
            className="admin-input"
            type="number"
            min="0"
            step="1"
            value={quotaInput}
            onChange={(e) => setQuotaInput(e.target.value)}
            placeholder="Sin configurar"
          />
        </label>
        <button type="submit" className="admin-btn-secondary">
          Guardar cupo
        </button>
        <p>{quota.configured ? `Cupo actual: ${quota.quota}` : 'Cupo no configurado'}</p>
      </form>

      <div className="admin-table-container">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Solicitud</th>
              <th>Pick</th>
              <th>Motivo</th>
              <th>Fecha</th>
              <th>Acciones</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row._id}>
                <td>{row._id}</td>
                <td>{row.pickId}</td>
                <td>{row.reason}</td>
                <td>{row.requestedAt ? new Date(row.requestedAt).toLocaleString('es-ES') : '—'}</td>
                <td>
                  <button type="button" className="admin-btn-secondary" onClick={() => handleReview(row._id, 'approved')}>
                    Aprobar
                  </button>
                  <button type="button" className="admin-btn-secondary" onClick={() => handleReview(row._id, 'rejected')}>
                    Rechazar
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length ? <p>No hay solicitudes pendientes.</p> : null}
      </div>
    </div>
  );
}
