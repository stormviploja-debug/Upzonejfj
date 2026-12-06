import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Lock } from 'lucide-react';
import Logo from '../../components/Logo.jsx';
import { inputCls } from '../../components/admin/Field.jsx';
import StatusMessage from '../../components/admin/StatusMessage.jsx';
import { useAuth } from '../../context/AuthContext.jsx';

export default function Login() {
  const { login } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(username, password);
    } catch (err) {
      setError({ ok: false, msg: err.message });
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-screen place-items-center px-5">
      <form onSubmit={submit} className="panel w-full max-w-sm space-y-5 p-8">
        <div className="flex justify-center"><Logo /></div>
        <h1 className="flex items-center justify-center gap-2 text-center text-xl font-bold">
          <Lock className="h-5 w-5 text-brand-400" aria-hidden="true" /> Área da equipe
        </h1>
        <div>
          <label htmlFor="user" className="mb-1.5 block text-sm font-semibold text-silver-200">Usuário</label>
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
