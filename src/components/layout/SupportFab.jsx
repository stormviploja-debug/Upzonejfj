import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, Headset, MessageCircle, Ticket, X } from 'lucide-react';
import { useContent } from '../../context/ContentContext.jsx';
import { useCustomer } from '../../context/CustomerContext.jsx';
import { safeUrl } from '../../lib/safeUrl.js';

// Botão flutuante de suporte: Discord (servidor de suporte) ou ticket pela conta do cliente.
export default function SupportFab() {
  const [open, setOpen] = useState(false);
  const { content } = useContent();
  const { status } = useCustomer();
  const discord = safeUrl(content?.settings?.discordUrl);
  const ticketTo = status === 'in' ? '/conta/tickets' : '/conta/entrar?voltar=/conta/tickets';

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <>
      {open && <button type="button" aria-label="Fechar" className="fixed inset-0 z-40 cursor-default bg-ink-950/50 backdrop-blur-[2px] sm:bg-transparent sm:backdrop-blur-0" onClick={() => setOpen(false)} />}
      <div className="fixed bottom-[calc(6rem+env(safe-area-inset-bottom,0px))] right-4 z-50 flex flex-col items-end gap-3 md:bottom-6 md:right-6">
        {open && (
          <div role="dialog" aria-label="Precisa de ajuda?" className="support-pop w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-brand-400/30 bg-ink-900/95 shadow-2xl shadow-brand-600/20 backdrop-blur-xl">
            <div className="relative flex items-start justify-between gap-3 border-b border-silver-400/10 bg-gradient-to-br from-brand-700/40 to-transparent p-4">
              <div>
                <h2 className="font-display text-lg font-bold text-white">Precisa de ajuda?</h2>
                <p className="mt-0.5 text-xs text-silver-400">Escolha como prefere falar com a equipe.</p>
              </div>
              <button type="button" onClick={() => setOpen(false)} aria-label="Fechar janela de ajuda" className="tap grid w-9 shrink-0 place-items-center rounded-lg text-silver-300 transition hover:bg-white/10 hover:text-white"><X className="h-5 w-5" /></button>
            </div>
            <div className="space-y-2 p-3">
              {discord && (
                <a href={discord} target="_blank" rel="noopener noreferrer" className="group flex items-center gap-3 rounded-xl border border-silver-400/10 bg-ink-800/80 p-3 transition hover:border-brand-400/50 hover:bg-ink-700/80">
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-indigo-500/15 text-indigo-300"><MessageCircle className="h-5 w-5" /></span>
                  <span className="min-w-0 flex-1"><span className="block text-sm font-bold text-white">Suporte pelo Discord</span><span className="block text-xs text-silver-400">Fale com a equipe no servidor</span></span>
                  <ExternalLink className="h-4 w-4 text-silver-500 transition group-hover:text-brand-300" />
                </a>
              )}
              <Link to={ticketTo} onClick={() => setOpen(false)} className="group flex items-center gap-3 rounded-xl border border-silver-400/10 bg-ink-800/80 p-3 transition hover:border-brand-400/50 hover:bg-ink-700/80">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-brand-500/15 text-brand-300"><Ticket className="h-5 w-5" /></span>
                <span className="min-w-0 flex-1"><span className="block text-sm font-bold text-white">Atendimento no site</span><span className="block text-xs text-silver-400">{status === 'in' ? 'Abrir ou acompanhar seus tickets' : 'Entre na conta para abrir um ticket'}</span></span>
              </Link>
            </div>
          </div>
        )}
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={open ? 'Fechar ajuda' : 'Abrir ajuda'} className="support-fab grid h-14 w-14 place-items-center rounded-full text-white">
          {open ? <X className="pop h-6 w-6" /> : <Headset className="pop h-6 w-6" />}
        </button>
      </div>
    </>
  );
}
