import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Loader2, LogOut } from 'lucide-react';

// Janela de confirmação para sair da conta. Fica em um portal (fora do cabeçalho) para cobrir a tela toda,
// inclusive o menu inferior do celular. Esc ou toque fora = cancelar.
export default function LogoutDialog({ open, onCancel, onConfirm }) {
  const [busy, setBusy] = useState(false);
  const cancelRef = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    cancelRef.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape' && !busy) onCancel(); };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [open, busy, onCancel]);
  if (!open) return null;
  const confirm = async () => {
    setBusy(true);
    try { await onConfirm(); } catch { /* a sessão local já foi encerrada pelo contexto */ } finally { setBusy(false); }
  };
  return createPortal(
    <div className="fixed inset-0 z-[80] grid place-items-center bg-ink-950/80 p-4 backdrop-blur-sm" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onCancel(); }}>
      <div role="alertdialog" aria-modal="true" aria-labelledby="logout-title" aria-describedby="logout-desc" className="fade-in w-full max-w-sm rounded-2xl border border-brand-400/30 bg-ink-900 p-6 shadow-[0_20px_60px_rgba(4,8,19,0.7)]">
        <h2 id="logout-title" className="text-lg font-bold text-white">Confirme a operação</h2>
        <p id="logout-desc" className="mt-3 text-[15px] text-silver-200">Deseja sair da sua conta UPZONE?</p>
        <div className="mt-6 flex flex-col gap-2.5">
          <button ref={cancelRef} type="button" disabled={busy} onClick={onCancel} className="tap inline-flex items-center justify-center rounded-xl border border-brand-400/25 bg-ink-800 px-4 py-3 text-sm font-semibold text-silver-100 transition hover:border-brand-400/60 hover:bg-ink-700 disabled:opacity-50">Cancelar</button>
          <button type="button" disabled={busy} onClick={confirm} className="tap inline-flex items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 py-3 text-sm font-bold text-white shadow-neon transition hover:bg-brand-500 disabled:cursor-not-allowed disabled:opacity-60">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <LogOut className="h-4 w-4" aria-hidden="true" />}Confirmar
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
