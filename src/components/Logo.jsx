export function LogoMark({ className = 'h-9 w-9' }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <path d="M24 3 42 13.5v21L24 45 6 34.5v-21z" fill="rgba(37,99,235,.08)" stroke="#3b82f6" strokeWidth="2.2" strokeLinejoin="round" />
      <path d="M15 13v13.5c0 5.7 3.9 9.5 9 9.5s9-3.8 9-9.5V13" fill="none" stroke="#bfdbfe" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M15 13v13.5c0 5.7 3.9 9.5 9 9.5s9-3.8 9-9.5V13" fill="none" stroke="#60a5fa" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
export default function Logo({ className = '' }) {
  return <span className={`inline-flex items-center gap-2.5 ${className}`}><LogoMark/><span className="font-display text-xl font-bold tracking-[0.18em] text-silver-100">UP<span className="text-brand-400">ZONE</span></span></span>;
}
