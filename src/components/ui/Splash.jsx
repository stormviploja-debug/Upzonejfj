import { LogoMark } from '../Logo.jsx';

export default function Splash() {
  return (
    <div className="grid min-h-screen place-items-center bg-ink-950" role="status" aria-label="Carregando">
      <LogoMark className="h-16 w-16 animate-glow" />
    </div>
  );
}
