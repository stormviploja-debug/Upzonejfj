import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Maximize2, X } from 'lucide-react';
import { safeUrl } from '../../lib/safeUrl.js';

// Toque para ampliar: coloque dentro de um contêiner "relative" que já mostra a imagem.
// Cobre a imagem com um botão (a imagem original continua intacta) e abre a versão inteira, sem cortes,
// numa camada em tela cheia. Fecha no X, tocando fora da imagem ou com Esc. Só apresentação: não chama a API.
export default function ImageZoom({ src, alt = '' }) {
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(false);
  const trigger = useRef(null);
  const closeBtn = useRef(null);
  const base = safeUrl(src);
  const url = retry && base.startsWith('/api/') ? `${base}${base.includes('?') ? '&' : '?'}r=1` : base;

  useEffect(() => { setFailed(false); setRetry(false); }, [base]);

  useEffect(() => {
    if (!open) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden'; // trava a rolagem da página por baixo
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', onKey);
    closeBtn.current?.focus();
    const opener = trigger.current;
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKey);
      opener?.focus?.(); // devolve o foco ao botão que abriu a imagem
    };
  }, [open]);

  if (!base) return null;
  return (
    <>
      <button
        ref={trigger}
        type="button"
        onClick={() => setOpen(true)}
        aria-label={alt ? `Ampliar imagem: ${alt}` : 'Ampliar imagem'}
        aria-haspopup="dialog"
        className="group absolute inset-0 z-10 cursor-zoom-in focus-visible:outline-offset-[-4px]"
      >
        <span aria-hidden="true" className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1.5 rounded-full border border-silver-100/20 bg-ink-950/70 px-2.5 py-1 text-xs font-semibold text-silver-100 backdrop-blur transition group-hover:border-brand-300/60 group-hover:bg-ink-900/85">
          <Maximize2 className="h-3.5 w-3.5" />Ampliar
        </span>
      </button>

      {open && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-label={alt ? `Imagem ampliada: ${alt}` : 'Imagem ampliada'}
          className="fade-in fixed inset-0 z-[100] flex items-center justify-center bg-ink-950/95 p-3 backdrop-blur-sm sm:p-8"
          style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top))', paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
          onClick={() => setOpen(false)}
        >
          <button
            ref={closeBtn}
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Fechar imagem"
            className="tap absolute right-3 top-3 z-10 grid h-11 w-11 place-items-center rounded-full border border-silver-100/25 bg-ink-800/90 text-white shadow-lg transition hover:border-brand-300 hover:bg-ink-700 sm:right-6 sm:top-6"
            style={{ top: 'max(0.75rem, env(safe-area-inset-top))' }}
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
          {failed ? (
            <p role="alert" className="rounded-xl border border-silver-400/20 bg-ink-800 px-4 py-3 text-sm text-silver-200" onClick={(e) => e.stopPropagation()}>Não foi possível carregar a imagem.</p>
          ) : (
            <img
              src={url}
              alt={alt}
              onClick={(e) => e.stopPropagation()}
              onError={() => (base.startsWith('/api/') && !retry ? setRetry(true) : setFailed(true))}
              className="max-h-full max-w-full rounded-xl object-contain shadow-[0_20px_60px_rgba(4,8,19,0.8)]"
            />
          )}
        </div>,
        document.body,
      )}
    </>
  );
}
