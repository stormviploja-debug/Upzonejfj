import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Lock, MessageCircle } from 'lucide-react';
import Logo from '../../components/Logo.jsx';
import { inputCls } from '../../components/admin/Field.jsx';
import StatusMessage from '../../components/admin/StatusMessage.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { get } from '../../lib/api.js';

const ERROS = {
  'nao-autorizado': 'Esta conta não está autorizada a acessar o painel. Peça ao proprietário para vincular o seu Discord ou Google.',
  oauth: 'Não foi possível concluir o login pelo provedor. Tente novamente.',
  muitas: 'Muitas tentativas. Aguarde alguns minutos.',
  servidor: 'Login indisponível: o servidor não está configurado corretamente.',
};

// Ícones simples (sem logotipos desenhados à mão): o texto do botão já identifica o provedor.
const DiscordIcon = () => <MessageCircle className="h-5 w-5" aria-hidden="true" />;
const GoogleIcon = () => <span className="grid h-5 w-5 place-items-center rounded-full bg-ink-950 text-xs font-extrabold text-white" aria-hidden="true">G</span>;

export default function Login() {
  const { login } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [providers, setProviders] = useState({});

  useEffect(() => {
    get('/auth/providers').then(setProviders).catch(() => {});
    const code = new URLSearchParams(window.location.search).get('erro');
    if (code) {
      setError({ ok: false, msg: ERROS[code] || 'Não foi possível entrar.' });
      window.history.replaceState(null, '', window.location.pathname); // limpa o ?erro= da barra de endereço
    }
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(username.trim(), password);
    } catch (err) {
      setError({ ok: false, msg: err.message });
      setBusy(false);
    }
  };

  const hasOAuth = providers.discord || providers.google;

  return (
    <div className="grid min-h-screen place-items-center px-5">
      <form onSubmit={submit} className="panel w-full max-w-sm space-y-5 p-8">
        <div className="flex justify-center"><Logo /></div>
        <h1 className="flex items-center justify-center gap-2 text-center text-xl font-bold">
          <Lock className="h-5 w-5 text-brand-400" aria-hidden="true" /> Área da equipe
        </h1>

        {hasOAuth && (
          <div className="grid gap-2">
            {providers.discord && <a href="/api/auth/discord/start?para=admin" className="tap inline-flex items-center justify-center gap-2.5 rounded-md bg-[#5865F2] px-4 py-2.5 text-sm font-semibold text-white transition hover:opacity-90"><DiscordIcon />Entrar com Discord</a>}
            {providers.google && <a href="/api/auth/google/start?para=admin" className="tap inline-flex items-center justify-center gap-2.5 rounded-md bg-white px-4 py-2.5 text-sm font-semibold text-ink-950 transition hover:opacity-90"><GoogleIcon />Entrar com Google</a>}
            <p className="text-center text-xs text-silver-400">ou entre com e-mail e senha</p>
          </div>
        )}

        <div>
          <label htmlFor="user" className="mb-1.5 block text-sm font-semibold text-silver-200">E-mail ou usuário</label>
          <input id="user" className={inputCls} autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} required />
        </div>
        <div>
          <label htmlFor="pass" className="mb-1.5 block text-sm font-semibold text-silver-200">Senha</label>
          <input id="pass" type="password" className={inputCls} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </div>
        <StatusMessage status={error} />
        <button
          type="submit"
          disabled={busy}
          className="w-full rounded-md bg-brand-600 px-5 py-3 text-sm font-semibold text-white shadow-neon transition hover:bg-brand-500 disabled:opacity-50"
        >
          {busy ? 'Entrando...' : 'Entrar'}
        </button>
        <Link to="/" className="block text-center text-sm text-silver-400 hover:text-white">Voltar ao site</Link>
      </form>
    </div>
  );
}
