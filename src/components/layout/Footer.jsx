import { Link } from 'react-router-dom';
import { ExternalLink } from 'lucide-react';
import Logo from '../Logo.jsx';
import { navLinks } from './Navbar.jsx';
import { useContent } from '../../context/ContentContext.jsx';
import { safeUrl } from '../../lib/safeUrl.js';

export default function Footer() {
  const { content } = useContent();
  const s = content.settings;
  const socials = (s.socialLinks || []).filter((l) => safeUrl(l.url));

  return (
    <footer className="mt-24 border-t border-silver-400/10 bg-ink-900/60">
      <div className="container-page grid gap-10 py-12 md:grid-cols-3">
        <div>
          <Logo />
          <p className="mt-4 max-w-xs text-sm text-silver-400">{s.footerText}</p>
          {s.contactEmail && (
            <a className="mt-3 inline-block text-sm text-brand-300 hover:text-brand-200" href={`mailto:${s.contactEmail}`}>
              {s.contactEmail}
            </a>
          )}
        </div>

        <nav aria-label="Rodapé">
          <h3 className="mb-3 text-sm font-semibold text-silver-100">Navegação</h3>
          <ul className="grid grid-cols-2 gap-2 text-sm">
            {navLinks.map((l) => (
              <li key={l.to}>
                <Link className="text-silver-400 transition hover:text-white" to={l.to}>{l.label}</Link>
              </li>
            ))}
            <li>
              <Link className="text-silver-400 transition hover:text-white" to="/termos">Termos</Link>
            </li>
          </ul>
        </nav>

        <div>
          <h3 className="mb-3 text-sm font-semibold text-silver-100">Redes</h3>
          <ul className="space-y-2 text-sm">
            <li>
              <a className="inline-flex items-center gap-1.5 text-silver-400 hover:text-white" href={safeUrl(s.discordUrl) || '#'} target="_blank" rel="noopener noreferrer">
                Discord <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </li>
            {socials.map((l) => (
              <li key={l.url}>
                <a className="inline-flex items-center gap-1.5 text-silver-400 hover:text-white" href={safeUrl(l.url)} target="_blank" rel="noopener noreferrer">
                  {l.label || l.url} <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="border-t border-silver-400/10">
        <div className="container-page flex flex-wrap items-center justify-between gap-3 py-5 text-xs text-silver-500">
          <span>© {new Date().getFullYear()} {s.siteName}. Todos os direitos reservados.</span>
        </div>
      </div>
    </footer>
  );
}
