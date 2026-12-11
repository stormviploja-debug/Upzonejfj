// Cabeçalho premium das abas da conta (Suporte, Compras, Entregas): ícone em destaque, título, subtítulo e ações.
// Só apresentação: não faz chamadas nem guarda estado.
export default function PageHeader({ icon: Icon, title, subtitle, children }) {
  return (
    <header className="relative flex flex-wrap items-center gap-4 overflow-hidden rounded-2xl border border-brand-400/25 bg-gradient-to-br from-brand-900/60 via-ink-800/80 to-ink-900 p-4 sm:p-5">
      <span aria-hidden="true" className="pointer-events-none absolute -right-12 -top-16 h-40 w-40 rounded-full bg-brand-500/20 blur-3xl" />
      <span className="relative grid h-12 w-12 shrink-0 place-items-center rounded-xl border border-amber-300/35 bg-ink-950/60 text-amber-200 shadow-[0_0_22px_rgba(251,191,36,0.12)]">
        <Icon className="h-6 w-6" aria-hidden="true" />
      </span>
      <div className="relative min-w-[12rem] flex-1 basis-[12rem]">
        <h1 className="font-display text-2xl font-extrabold leading-tight text-white">{title}</h1>
        {subtitle && <p className="mt-0.5 text-sm text-silver-300">{subtitle}</p>}
      </div>
      {children && <div className="relative flex w-full flex-wrap items-center gap-2 sm:w-auto">{children}</div>}
    </header>
  );
}
