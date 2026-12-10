export default function PageHero({ title, subtitle, children }) {
  return (
    <section className="relative overflow-hidden border-b border-silver-400/10">
      <div className="grid-bg absolute inset-0 opacity-70" aria-hidden="true" />
      <div className="container-page relative py-16 sm:py-24">
        <h1 className="max-w-3xl animate-enter text-4xl font-bold sm:text-5xl">{title}</h1>
        {subtitle && <p className="mt-5 max-w-2xl animate-enter text-lg text-silver-300 [animation-delay:120ms]">{subtitle}</p>}
        {children && <div className="mt-8 flex flex-wrap gap-3 animate-enter [animation-delay:220ms]">{children}</div>}
      </div>
    </section>
  );
}
