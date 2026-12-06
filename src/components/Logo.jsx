export function LogoMark({ className = 'h-9 w-9' }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <path d="M24 3 42 13.5v21L24 45 6 34.5v-21z" fill="none" stroke="#8b5cf6" strokeWidth="2.2" strokeLinejoin="round" opacity=".8" />
      <path d="M15 27 24 16l9 11" fill="none" stroke="#d9dce3" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M15 34 24 23l9 11" fill="none" stroke="#a78bfa" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function Logo({ className = '' }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <LogoMark />
      <span className="font-display text-xl font-bold tracking-[0.18em] text-silver-100">
        UP<span className="text-brand-400">ZONE</span>
      </span>
    </span>
  );
}
