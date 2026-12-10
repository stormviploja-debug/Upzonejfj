import { useEffect, useRef } from 'react';

// Status dos tickets: Aberto (aguardando a equipe), Em atendimento, TICKET FECHADO (bloqueado; só a administração reabre).
export const TICKET_STATUS = {
  open: { label: 'Aberto', tone: 'green' },
  in_progress: { label: 'Em atendimento', tone: 'blue' },
  closed: { label: 'TICKET FECHADO', tone: 'red' },
};
export const ticketStatus = (s) => TICKET_STATUS[s] || TICKET_STATUS.open;
export const TICKET_CATS = { pedido: 'Pedido', pagamento: 'Pagamento', vip: 'VIP', produto: 'Produto', conta: 'Conta', outro: 'Outro' };

// "Visto até": guarda no aparelho o último id de mensagem que a pessoa já viu em cada ticket (só para indicar novidades).
const KEY = (scope) => `upzone_tkt_seen_${scope}`;
const readMap = (scope) => { try { const v = JSON.parse(localStorage.getItem(KEY(scope)) || '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; } };
export const getSeen = (scope, code) => Number(readMap(scope)[code]) || 0;
export function markSeen(scope, code, id) {
  if (!id || id <= getSeen(scope, code)) return;
  try { const m = readMap(scope); m[code] = id; localStorage.setItem(KEY(scope), JSON.stringify(m)); } catch { /* sem storage */ }
}
// Há mensagem do outro lado que ainda não foi vista? (scope: 'user' = cliente, 'admin' = equipe)
export const hasUnread = (scope, t) => Boolean(t.last_message_id) && t.last_author_type === (scope === 'admin' ? 'user' : 'admin') && t.last_message_id > getSeen(scope, t.code);

// Atualização automática: chama fn a cada `ms` enquanto a aba está visível, retoma ao voltar para a aba e
// espaça as tentativas quando há erro de rede. Nunca roda duas chamadas ao mesmo tempo.
export function usePolling(fn, ms) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    let stop = false, timer = null, fails = 0, running = false;
    const tick = async () => {
      if (stop || running || document.visibilityState === 'hidden') return;
      running = true;
      try { await ref.current(); fails = 0; } catch { fails = Math.min(fails + 1, 5); } finally { running = false; }
    };
    const loop = () => { timer = setTimeout(async () => { await tick(); if (!stop) loop(); }, ms * (1 + fails)); };
    const wake = () => { if (document.visibilityState === 'visible') tick(); };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('focus', wake);
    loop();
    return () => { stop = true; clearTimeout(timer); document.removeEventListener('visibilitychange', wake); window.removeEventListener('focus', wake); };
  }, [ms]);
}
