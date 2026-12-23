import { useEffect, useMemo, useState } from 'react';
import {
  getProfessionalVoidQuota,
  listAnalystProfessionalPicks,
  listMyProfessionalPicks,
  publishProfessionalPick,
  requestProfessionalPickVoid,
} from '../../services/analystPickService';
import './ProfessionalPicksPanel.css';

const MARKET_OPTIONS = [
  { id: '1X2', label: '1X2' },
  { id: 'OU_GOALS', label: 'Over/Under goles' },
  { id: 'BTTS', label: 'Ambos marcan' },
];

const SELECTIONS = {
  '1X2': [
    { id: 'home', label: 'Local' },
    { id: 'draw', label: 'Empate' },
    { id: 'away', label: 'Visitante' },
  ],
  OU_GOALS: [
    { id: 'over', label: 'Over' },
    { id: 'under', label: 'Under' },
  ],
  BTTS: [
    { id: 'yes', label: 'Sí' },
    { id: 'no', label: 'No' },
  ],
};

function formatDate(value) {
  if (!value) return '—';
  return new Date(value).toLocaleString('es-ES');
}

function marketLabel(pick) {
  if (pick.market === 'OU_GOALS') return `Over/Under ${pick.marketLine ?? ''}`.trim();
  if (pick.market === 'BTTS') return 'Ambos marcan';
  return '1X2';
}

export default function ProfessionalPicksPanel({
  analystId,
  canPublish = false,
  title = 'Mis pronósticos profesionales',
}) {
  const [picks, setPicks] = useState([]);
  const [quota, setQuota] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    fixtureId: '',
    market: '1X2',
    selection: 'home',
    marketLine: '2.5',
    explanation: '',
  });

  const selections = useMemo(() => SELECTIONS[form.market] || [], [form.market]);

  async function load() {
    setLoading(true);
    setError('');
    try {
      const rows = canPublish
        ? await listMyProfessionalPicks()
        : await listAnalystProfessionalPicks(analystId);
      setPicks(rows);
      if (canPublish) {
        setQuota(await getProfessionalVoidQuota());
      }
    } catch (err) {
      setError(err.message || 'No se pudieron cargar los pronósticos profesionales');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [analystId, canPublish]);

  async function handlePublish(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      await publishProfessionalPick({
        fixtureId: Number(form.fixtureId),
        market: form.market,
        selection: form.selection,
        marketLine: form.market === 'OU_GOALS' ? Number(form.marketLine) : null,
        explanation: form.explanation,
      });
      setForm((prev) => ({ ...prev, fixtureId: '', explanation: '' }));
      await load();
    } catch (err) {
      setError(err.message || 'No se pudo publicar');
    } finally {
      setSaving(false);
    }
  }

  async function handleVoid(pickId) {
    const reason = window.prompt('Motivo de la solicitud de anulación:');
    if (!reason) return;
    try {
      await requestProfessionalPickVoid(pickId, reason);
      await load();
    } catch (err) {
      setError(err.message || 'No se pudo solicitar la anulación');
    }
  }

  return (
    <section className="professional-picks">
      <header className="professional-picks__header">
        <h2>{title}</h2>
        <p>
          Registro profesional ligado a partidos reales. El historial manual anterior permanece
          separado y no está verificado automáticamente.
        </p>
      </header>

      {canPublish ? (
        <form className="professional-picks__form" onSubmit={handlePublish}>
          <label>
            ID del partido
            <input
              value={form.fixtureId}
              onChange={(e) => setForm((prev) => ({ ...prev, fixtureId: e.target.value }))}
              required
            />
          </label>
          <label>
            Mercado
            <select
              value={form.market}
              onChange={(e) =>
                setForm((prev) => ({
                  ...prev,
                  market: e.target.value,
                  selection: SELECTIONS[e.target.value][0].id,
                }))
              }
            >
              {MARKET_OPTIONS.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          {form.market === 'OU_GOALS' ? (
            <label>
              Línea
              <select
                value={form.marketLine}
                onChange={(e) => setForm((prev) => ({ ...prev, marketLine: e.target.value }))}
              >
                <option value="1.5">1.5</option>
                <option value="2.5">2.5</option>
                <option value="3.5">3.5</option>
              </select>
            </label>
          ) : null}
          <label>
            Selección
            <select
              value={form.selection}
              onChange={(e) => setForm((prev) => ({ ...prev, selection: e.target.value }))}
            >
              {selections.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label className="professional-picks__full">
            Explicación
            <textarea
              value={form.explanation}
              onChange={(e) => setForm((prev) => ({ ...prev, explanation: e.target.value }))}
              rows={3}
            />
          </label>
          <p className="professional-picks__hint">
            La cuota se captura en el servidor. Si no hay una cuota observada fiable, la publicación
            queda bloqueada. El stake es de 1 unidad.
          </p>
          <button type="submit" className="gl-btn-gold" disabled={saving}>
            {saving ? 'Publicando…' : 'Publicar pronóstico'}
          </button>
        </form>
      ) : null}

      {canPublish && quota && !quota.configured ? (
        <p className="professional-picks__hint">
          El cupo mensual de anulaciones aún no está configurado. Las solicitudes quedan bloqueadas
          hasta una decisión administrativa.
        </p>
      ) : null}

      {error ? <p className="professional-picks__error">{error}</p> : null}
      {loading ? <p>Cargando pronósticos profesionales…</p> : null}

      {!loading && !picks.length ? (
        <p className="professional-picks__empty">Todavía no hay pronósticos profesionales.</p>
      ) : null}

      <div className="professional-picks__list">
        {picks.map((pick) => (
          <article key={pick.id} className="professional-picks__card">
            <div className="professional-picks__card-head">
              <strong>
                {pick.homeTeam} vs {pick.awayTeam}
              </strong>
              <span className={`professional-picks__status professional-picks__status--${pick.status}`}>
                {pick.status === 'voided' ? 'Anulado' : 'Pendiente'}
              </span>
            </div>
            <p>
              {marketLabel(pick)} · Inicio {formatDate(pick.kickoffAt)}
            </p>
            {pick.locked ? (
              <p className="professional-picks__locked">
                Suscríbete para ver la selección, la cuota y la explicación.
              </p>
            ) : (
              <>
                <p>
                  Selección: <strong>{pick.selection}</strong> · Cuota:{' '}
                  <strong>{pick.oddsSnapshot?.value ?? '—'}</strong>
                </p>
                {pick.explanation ? <p>{pick.explanation}</p> : null}
              </>
            )}
            {canPublish && pick.status === 'pending' ? (
              <button type="button" className="gl-btn-secondary" onClick={() => handleVoid(pick.id)}>
                Solicitar anulación
              </button>
            ) : null}
          </article>
        ))}
      </div>
    </section>
  );
}
