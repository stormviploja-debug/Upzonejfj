import Button from '../components/ui/Button.jsx';
import usePageTitle from '../lib/usePageTitle.js';

export default function NotFound() {
  usePageTitle('Página não encontrada');
  return (
    <section className="container-page grid place-items-center py-28 text-center">
      <p className="font-display text-7xl font-bold text-brand-400">404</p>
      <h1 className="mt-4 text-2xl font-bold">Página não encontrada</h1>
      <p className="mt-2 text-silver-300">O endereço pode ter mudado ou não existe mais.</p>
      <Button to="/" className="mt-8">Voltar ao início</Button>
    </section>
  );
}
