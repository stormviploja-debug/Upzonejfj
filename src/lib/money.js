export const brl = (cents) => (Number(cents || 0) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export const dt = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '');
export const day = (iso) => (iso ? new Date(iso).toLocaleDateString('pt-BR') : '');
// "12,50" ou "12.50" -> 1250 (centavos); inválido -> null
export const toCents = (txt) => {
  const n = Number(String(txt).replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null;
};
export const fromCents = (c) => (Number(c || 0) / 100).toFixed(2).replace('.', ',');
