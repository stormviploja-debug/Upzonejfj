// Elemento principal da home: chevrons que sobem em sequência (o "UP" de UPZONE).
export default function AscentMark() {
  const rows = [0, 1, 2, 3, 4];
  return (
    <div className="relative mx-auto grid h-72 w-72 place-items-center sm:h-96 sm:w-96" aria-hidden="true">
      <div className="absolute inset-6 rounded-full bg-brand-600/20 blur-3xl animate-glow" />
      <div className="absolute inset-0 rounded-full border border-brand-400/20" />
      <div className="absolute inset-10 rounded-full border border-silver-400/10" />
      <svg viewBox="0 0 120 150" className="relative h-4/5 w-4/5 drop-shadow-[0_0_14px_rgba(59, 130, 246,.6)]">
        {rows.map((i) => (
          <path
            key={i}
            d={`M20 ${128 - i * 24} 60 ${96 - i * 24} 100 ${128 - i * 24}`}
            fill="none"
            stroke={i % 2 ? '#d9dce3' : '#60a5fa'}
            strokeWidth="7"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="animate-ascend"
            style={{ animationDelay: `${i * 0.28}s` }}
          />
        ))}
      </svg>
    </div>
  );
}
