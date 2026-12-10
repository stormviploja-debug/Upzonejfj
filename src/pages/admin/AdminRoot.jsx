import { useEffect } from 'react';
import { AuthProvider, useAuth } from '../../context/AuthContext.jsx';
import { apiEnabled } from '../../lib/api.js';
import AdminLayout from '../../components/admin/AdminLayout.jsx';
import Splash from '../../components/ui/Splash.jsx';
import Button from '../../components/ui/Button.jsx';
import Login from './Login.jsx';

function ApiOff() {
  return (
    <section className="container-page grid min-h-screen max-w-xl place-items-center py-16">
      <div className="panel p-8">
        <h1 className="text-2xl font-bold">API desligada neste modo</h1>
        <p className="mt-3 text-silver-300">
          O painel precisa da API (Cloudflare Functions + D1). Para testar localmente, rode em dois terminais:
        </p>
        <pre className="mt-4 overflow-x-auto rounded-md bg-ink-900 p-4 text-sm text-silver-200">{`npm run dev:api\nnpm run dev:full`}</pre>
        <p className="mt-3 text-sm text-silver-400">Detalhes completos no README.md.</p>
        <Button to="/" variant="ghost" className="mt-6">Voltar ao site</Button>
      </div>
    </section>
  );
}

function Gate() {
  const { status } = useAuth();
  return status === 'loading' ? <Splash /> : status === 'in' ? <AdminLayout /> : <Login />;
}

export default function AdminRoot() {
  useEffect(() => {
    document.title = 'Painel | UPZONE';
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex,nofollow';
    document.head.appendChild(meta);
    return () => meta.remove();
  }, []);

  if (!apiEnabled) return <ApiOff />;
  return (
    <AuthProvider>
      <Gate />
    </AuthProvider>
  );
}
