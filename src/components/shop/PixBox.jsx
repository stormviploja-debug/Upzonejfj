import { useEffect, useState } from 'react';
import { Check, Copy, QrCode, ShieldCheck } from 'lucide-react';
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
    <div className="pix-panel">
      <div className="relative flex items-center gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-brand-500/20 text-brand-200 shadow-neon"><QrCode className="h-5 w-5" aria-hidden="true" /></span>
        <div className="min-w-0">
          <h3 className="font-display text-base font-bold text-white">Pague com PIX</h3>
          <p className="text-xs text-silver-300">{key && qr ? 'Copie a chave ou leia o QR Code no app do seu banco.' : key ? 'Copie a chave e pague no app do seu banco.' : 'Leia o QR Code no app do seu banco.'}</p>
        </div>
      </div>
      <div className={`relative mt-4 grid items-center gap-5 ${key && qr ? 'md:grid-cols-[1fr_auto]' : ''}`}>
        {key && (
          <div className="min-w-0 space-y-3">
            <p className="text-[11px] font-semibold uppercase tracking-widest text-brand-300">Chave PIX</p>
            <p className="pix-key" data-testid="pix-key">{key}</p>
            <button type="button" onClick={copy} className={`btn-buy md:w-auto md:px-6 ${copied ? 'btn-buy-done' : ''}`}>
              {copied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
              {copied ? 'Chave copiada!' : 'Copiar chave PIX'}
            </button>
            {copied === false && <p className="text-xs text-amber-200" role="alert">Não foi possível copiar automaticamente. Selecione a chave acima e copie manualmente.</p>}
          </div>
        )}
        {qr && (
          <div className="space-y-3 px-2 py-1">
            <div className="pix-qr"><img src={`/api/${qr}`} alt="QR Code PIX" className="h-auto w-full object-contain" loading="lazy" /></div>
            <p className="text-center text-xs text-silver-400">{key ? 'Ou leia o QR Code' : 'QR Code PIX'}</p>
          </div>
        )}
      </div>
      <p className="relative mt-4 flex items-center gap-2 border-t border-brand-400/15 pt-3 text-xs text-silver-400"><ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />Confira o valor antes de pagar. Depois, envie o comprovante abaixo para a equipe aprovar.</p>
    </div>
  );
}
