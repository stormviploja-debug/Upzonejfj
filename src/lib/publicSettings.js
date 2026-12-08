import { useEffect, useState } from 'react';
import { apiEnabled, get } from './api.js';

// Configurações públicas da loja (nome, logo, cor, termos...) vindas do painel, em cache de módulo.
let cache = null;
let pending = null;
const listeners = new Set();

function mix(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => Math.round(c + (255 - c) * amount));
  return ch.join(' ');
}
export function applyTheme(color) {
  if (!/^#[0-9a-fA-F]{6}$/.test(color || '')) return;
  const n = parseInt(color.slice(1), 16);
  const root = document.documentElement.style;
  root.setProperty('--b600', `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`);
  root.setProperty('--b500', mix(color, 0.12));
  root.setProperty('--b400', mix(color, 0.32));
}
function load(fresh = false) {
  if (cache || pending || !apiEnabled) return;
  pending = get(fresh ? `/settings?t=${Date.now()}` : '/settings') // "fresh" ignora o cache do navegador (alterações do painel aparecem na hora)
    .then((r) => { cache = r.settings || {}; applyTheme(cache.primary_color); listeners.forEach((l) => l(cache)); })
    .catch(() => { cache = {}; })
    .finally(() => { pending = null; });
}
export const refreshPublicSettings = () => { cache = null; load(true); };
export default function usePublicSettings() {
  const [s, setS] = useState(cache || {});
  useEffect(() => { listeners.add(setS); load(); return () => listeners.delete(setS); }, []);
  return s;
}
