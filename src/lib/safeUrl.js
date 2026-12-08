// Só permite links http(s), mailto e caminhos internos. Bloqueia "javascript:" e similares.
export function safeUrl(url) {
  if (!url || typeof url !== 'string') return '';
  const u = url.trim();
  if (u.startsWith('/') && !u.startsWith('//')) return u;
  try {
    const parsed = new URL(u);
    return ['http:', 'https:', 'mailto:'].includes(parsed.protocol) ? u : '';
  } catch {
    return '';
  }
}

export const isExternal = (url) => /^https?:\/\//i.test(url || '');
export const isInternal = (url) => typeof url === 'string' && url.startsWith('/') && !url.startsWith('//');
