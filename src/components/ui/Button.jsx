import { Link } from 'react-router-dom';
import { isExternal, isInternal, safeUrl } from '../../lib/safeUrl.js';

const base =
  'inline-flex items-center justify-center gap-2 rounded-md px-5 py-3 text-sm font-semibold transition duration-300 disabled:cursor-not-allowed disabled:opacity-50';

const variants = {
  primary: 'bg-brand-600 text-white shadow-neon hover:bg-brand-500 hover:shadow-neon-lg',
  silver: 'bg-silver-100 text-ink-950 hover:bg-white',
  ghost: 'border border-silver-400/30 text-silver-100 hover:border-brand-400 hover:bg-brand-500/10',
  danger: 'border border-red-500/40 text-red-300 hover:bg-red-500/10',
};

/**
 * - to="/rota"      -> navegação interna
 * - href="https://" -> link (externo abre em nova aba; links inválidos ficam desativados)
 * - sem to/href     -> botão normal (onClick)
 */
export default function Button({ to, href, variant = 'primary', className = '', children, ...rest }) {
  const cls = `${base} ${variants[variant]} ${className}`;

  if (to) return <Link to={to} className={cls} {...rest}>{children}</Link>;

  if (href !== undefined) {
    const safe = safeUrl(href);
    if (!safe) {
      return (
        <span className={`${cls} cursor-not-allowed opacity-50`} aria-disabled="true" title="Link ainda não configurado">
          {children}
        </span>
      );
    }
    if (isInternal(safe)) return <Link to={safe} className={cls} {...rest}>{children}</Link>;
    return (
      <a href={safe} className={cls} {...(isExternal(safe) ? { target: '_blank', rel: 'noopener noreferrer' } : {})} {...rest}>
        {children}
      </a>
    );
  }

  return <button type="button" className={cls} {...rest}>{children}</button>;
}
