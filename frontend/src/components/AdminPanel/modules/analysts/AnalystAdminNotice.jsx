import { useState } from 'react';
import {
  deliverT03NoticeLab,
  prepareT03Notice,
  previewT03Notice,
} from '../../../../services/analystPickService';

export default function AnalystAdminNotice() {
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  async function handlePreview() {
    setError('');
    setInfo('');
    try {
      setPreview(await previewT03Notice());
    } catch (err) {
      setError(err.message);
    }
  }

  async function handlePrepare() {
    setError('');
    try {
      const data = await prepareT03Notice();
      setInfo(`Aviso preparado para ${data.recipientCount} destinatarios.`);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleLabDeliver() {
    setError('');
    try {
      const data = await deliverT03NoticeLab();
      setInfo(`Entrega de laboratorio completada para ${data.recipientCount} destinatarios.`);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="admin-panel-card">
      <h3>Aviso oficial a suscriptores de analistas</h3>
      <p>
        El texto y el envío real requieren aprobación posterior. Esta pantalla solo permite
        previsualizar, contar destinatarios y, en laboratorio, entregar a bandejas ficticias.
      </p>
      {error ? <div className="admin-error">{error}</div> : null}
      {info ? <p>{info}</p> : null}
      <div className="admin-module-actions">
        <button type="button" className="admin-btn-secondary" onClick={handlePreview}>
          Previsualizar
        </button>
        <button type="button" className="admin-btn-secondary" onClick={handlePrepare}>
          Preparar
        </button>
        <button type="button" className="admin-btn-secondary" onClick={handleLabDeliver}>
          Entregar solo en laboratorio
        </button>
      </div>
      {preview ? (
        <div>
          <p>
            Destinatarios únicos: <strong>{preview.recipientCount}</strong> · Suscripciones:{' '}
            <strong>{preview.subscriptionCount}</strong>
          </p>
          <h4>{preview.title}</h4>
          <p>{preview.content}</p>
        </div>
      ) : null}
    </div>
  );
}
