import { useEffect, useState } from 'react';
import { ImageIcon } from 'lucide-react';
import { safeUrl } from '../../lib/safeUrl.js';

// Mostra a imagem; se não houver URL ou ela falhar, mostra um espaço reservado.
export default function SmartImage({ src, alt = '', className = '', ratio = 'aspect-video' }) {
  const [failed, setFailed] = useState(false);
  const url = safeUrl(src);

  useEffect(() => setFailed(false), [url]);

  if (!url || failed) {
    return (
      <div
        role="img"
        aria-label={alt || 'Imagem indisponível'}
        className={`${ratio} ${className} relative grid place-items-center overflow-hidden bg-gradient-to-br from-brand-900/60 via-ink-800 to-ink-900`}
      >
        <div className="grid-bg absolute inset-0 opacity-60" />
        <ImageIcon className="relative h-7 w-7 text-silver-400/50" aria-hidden="true" />
      </div>
    );
  }
  return (
    <img
      src={url}
      alt={alt}
      loading="lazy"
      onError={() => setFailed(true)}
      className={`${ratio} ${className} w-full object-cover`}
    />
  );
}
