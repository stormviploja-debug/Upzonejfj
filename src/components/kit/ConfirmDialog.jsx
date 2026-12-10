import { useEffect, useRef } from 'react';
import { AlertTriangle, Loader2, Trash2 } from 'lucide-react';

// Botão de exclusão padrão do painel (mesma aparência em cupons, VIP e produtos).
export function DeleteBtn({ onClick, label = 'Excluir', disabled }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-label={label}
      className="tap inline-flex items-center justify-center gap-1.5 rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2.5 text-sm font-semibold text-red-300 transition hover:border-red-400 hover:bg-red-500/20 hover:text-red-200 disabled:cursor-not-allowed disabled:opacity-50">
      <Trash2 className="h-4 w-4" aria-hidden="true" />{label}
    </button>
  );
}

// Janela de confirmação para ações destrutivas. Fica aberta até a ação terminar; se falhar, mostra o erro e permite tentar de novo.
export default function ConfirmDialog({ open, title, children, confirmLabel = 'Excluir', busyLabel = 'Excluindo...', busy = false, error = '', onConfirm, onCancel }) {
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
  return (
    <div className="fixed inset-0 z-[70] grid place-items-end bg-ink-950/80 p-3 backdrop-blur-sm sm:place-items-center sm:p-6" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onCancel(); }}>
      <div role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" className="fade-in w-full max-w-md rounded-2xl border border-red-500/30 bg-ink-900 p-5 shadow-2xl sm:p-6">
        <div className="flex items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-red-500/15 text-red-300"><AlertTriangle className="h-5 w-5" aria-hidden="true" /></span>
          <div className="min-w-0 flex-1">
            <h2 id="confirm-title" className="text-lg font-bold text-white">{title}</h2>
            <div className="mt-1.5 space-y-2 text-sm text-silver-300 [overflow-wrap:anywhere]">{children}</div>
          </div>
        </div>
        {error && <p role="alert" className="mt-4 rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-200">{error}</p>}
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button ref={cancelRef} type="button" disabled={busy} onClick={onCancel} className="tap inline-flex items-center justify-center rounded-md border border-silver-400/30 px-4 py-2.5 text-sm font-semibold text-silver-100 transition hover:border-brand-400 hover:bg-brand-500/10 disabled:opacity-50">Cancelar</button>
          <button type="button" disabled={busy} onClick={onConfirm} className="tap inline-flex items-center justify-center gap-2 rounded-md bg-red-600 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-60">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Trash2 className="h-4 w-4" aria-hidden="true" />}{busy ? busyLabel : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
