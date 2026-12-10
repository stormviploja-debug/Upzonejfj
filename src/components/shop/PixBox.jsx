import { useEffect, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { refreshPublicSettings } from '../../lib/publicSettings.js';

// Dados do PIX configurados no painel (Painel → PIX). Só mostra o que realmente foi cadastrado.
export default function PixBox({ s }) {
  const [copied, setCopied] = useState(null); // null | true | false (falhou)
  useEffect(() => { refreshPublicSettings(); }, []); // pega a chave/QR mais recentes salvos no painel
  const key = (s.pix_key || '').trim();
  const qr = s.pix_qr_key || '';
  if (!key && !qr) return null;

  const copy = async () => {
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(key);
      else {
        const t = document.createElement('textarea'); t.value = key; t.setAttribute('readonly', ''); t.style.position = 'fixed'; t.style.opacity = '0';
        document.body.appendChild(t); t.select(); const ok = document.execCommand('copy'); t.remove();
        if (!ok) throw new Error('copy');
      }
      setCopied(true); setTimeout(() => setCopied(null), 2500);
    } catch { setCopied(false); }
  };

  return (
    <div className="space-y-3 rounded-md bg-ink-900 p-4">
      <h3 className="text-sm font-bold text-white">Pague com PIX</h3>
      {key && (
        <div className="space-y-2">
          <p className="text-xs text-silver-400">Chave PIX</p>
          <p className="break-all rounded-md border border-silver-400/20 px-3 py-2 font-mono text-sm text-white" data-testid="pix-key">{key}</p>
          <button type="button" onClick={copy} className="tap inline-flex items-center gap-2 rounded-md bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white shadow-neon hover:bg-brand-500">
            {copied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
            {copied ? 'Chave copiada!' : 'Copiar chave PIX'}
          </button>
          {copied === false && <p className="text-xs text-amber-200" role="alert">Não foi possível copiar automaticamente. Selecione a chave acima e copie manualmente.</p>}
        </div>
      )}
      {qr && (
        <div className="space-y-2">
          <p className="text-xs text-silver-400">Ou leia o QR Code no app do seu banco</p>
          <div className="mx-auto grid w-full max-w-[16rem] place-items-center rounded-xl border-2 border-brand-400/60 bg-white p-3">
            <img src={`/api/${qr}`} alt="QR Code PIX" className="h-auto w-full object-contain" loading="lazy" />
          </div>
        </div>
      )}
    </div>
  );
}
