import { useEffect, useState } from 'react';
import { safeUrl } from '../../lib/safeUrl.js';

// Foto do usuário. Sem foto (ou se ela não carregar) aparece o avatar padrão: silhueta em azul.
export default function UserAvatar({ src, size = 64, className = '', alt = '' }) {
  const [bad, setBad] = useState(false);
  useEffect(() => setBad(false), [src]);
  const url = typeof src === 'string' && src.startsWith('blob:') ? src : safeUrl(src); // blob: = prévia local da foto escolhida
  const box = { width: size, height: size };
  if (url && !bad) return <img src={url} alt={alt} referrerPolicy="no-referrer" onError={() => setBad(true)} className={`shrink-0 rounded-full object-cover ring-2 ring-brand-400/40 ${className}`} style={box} />;
  return (
    <span role="img" aria-label={alt || 'Avatar padrão'} data-default-avatar="true" className={`grid shrink-0 place-items-center overflow-hidden rounded-full bg-gradient-to-br from-brand-700 to-brand-400 ring-2 ring-brand-400/40 ${className}`} style={box}>
      <svg viewBox="0 0 64 64" width={size * 0.8} height={size * 0.8} fill="currentColor" className="translate-y-[12%] text-white/85" aria-hidden="true">
        <circle cx="32" cy="23" r="11" />
        <path d="M10 62c0-13 10-22 22-22s22 9 22 22z" />
      </svg>
    </span>
  );
}
