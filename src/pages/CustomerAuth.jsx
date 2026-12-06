import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, CheckCircle2, LockKeyhole, Mail, ShieldCheck } from 'lucide-react';
import Logo from '../components/Logo.jsx';
import { customerRegister, forgotPassword } from '../lib/api.js';
import { useCustomer } from '../context/CustomerContext.jsx';
import usePageTitle from '../lib/usePageTitle.js';

export default function CustomerAuth({ mode = 'login' }) {
  const location = useLocation(); const navigate = useNavigate(); const { login } = useCustomer();
  const [name, setName] = useState(''); const [email, setEmail] = useState(new URLSearchParams(location.search).get('email') || '');
  const [password, setPassword] = useState(''); const [busy, setBusy] = useState(false); const [message, setMessage] = useState(''); const oauthError = new URLSearchParams(location.search).get('erro'); const [error, setError] = useState(oauthError ? ({ oauth_cancelado: 'A autenticação foi cancelada.', oauth_state: 'A sessão de autenticação expirou. Tente novamente.', oauth_token: 'O provedor recusou a autenticação. Tente novamente.', oauth_profile: 'Não foi possível obter seu perfil do provedor.', email_nao_verificado: 'O provedor não confirmou que o e-mail está verificado.' }[oauthError] || 'Não foi possível entrar pelo provedor escolhido.') : '');
  usePageTitle(mode === 'register' ? 'Criar conta' : mode === 'forgot' ? 'Recuperar senha' : 'Entrar');
  const rawReturn = new URLSearchParams(location.search).get('redirect') || '/conta';
  const returnTo = rawReturn.startsWith('/') && !rawReturn.startsWith('//') ? rawReturn : '/conta';
  const submit = async (event) => {
    event.preventDefault(); setBusy(true); setMessage(''); setError('');
    try {
      if (mode === 'register') {
        const result = await customerRegister({ displayName: name, email, password });
        setMessage(result.message);
      } else if (mode === 'forgot') {
        const result = await forgotPassword(email); setMessage(result.message);
      } else {
        await login(email, password);
        const target = new URLSearchParams(location.search).get('redirect') || '/conta';
        navigate(target.startsWith('/') ? target : '/conta', { replace: true });
      }
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };
  return (
    <section className="container-page grid min-h-[75vh] place-items-center py-12">
      <div className="panel w-full max-w-lg p-6 sm:p-9">
        <div className="mb-7 flex flex-col items-center text-center"><Logo /><p className="mt-5 text-sm font-semibold uppercase tracking-[.22em] text-brand-300">Área do cliente</p>
          <h1 className="mt-2 text-2xl font-bold">{mode === 'register' ? 'Crie sua conta UPZONE' : mode === 'forgot' ? 'Recupere seu acesso' : 'Bem-vindo de volta'}</h1>
          <p className="mt-2 text-sm text-silver-400">Acompanhe pedidos, VIPs e atendimento em um só lugar.</p>
        </div>
        {mode === 'login' && <div className="grid gap-3 sm:grid-cols-2">
          <a href={`/api/oauth/discord/start?return_to=${encodeURIComponent(returnTo)}`} className="flex items-center justify-center gap-2 rounded-lg border border-silver-400/15 bg-white/5 px-4 py-3 text-sm font-semibold hover:border-brand-400/50"><span className="text-lg">◉</span> Discord</a>
          <a href={`/api/oauth/google/start?return_to=${encodeURIComponent(returnTo)}`} className="flex items-center justify-center gap-2 rounded-lg border border-silver-400/15 bg-white/5 px-4 py-3 text-sm font-semibold hover:border-brand-400/50"><span className="font-bold text-lg">G</span> Google</a>
        </div>}
        {mode === 'login' && <div className="my-5 flex items-center gap-3 text-xs uppercase tracking-wider text-silver-500"><span className="h-px flex-1 bg-white/10" /> ou com e-mail <span className="h-px flex-1 bg-white/10" /></div>}
        <form onSubmit={submit} className="space-y-4">
          {mode === 'register' && <label className="block text-sm font-semibold">Nome de exibição<input className="form-control mt-2" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} minLength={2} required /></label>}
          <label className="block text-sm font-semibold">E-mail<input className="form-control mt-2" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
          {mode !== 'forgot' && <label className="block text-sm font-semibold">Senha<input className="form-control mt-2" type="password" autoComplete={mode === 'register' ? 'new-password' : 'current-password'} value={password} onChange={(e) => setPassword(e.target.value)} minLength={mode === 'register' ? 10 : 1} required /></label>}
          {mode === 'register' && <p className="text-xs text-silver-500">Use pelo menos 10 caracteres. Será necessário confirmar o e-mail.</p>}
          {error && <p className="rounded-lg border border-red-400/20 bg-red-400/10 p-3 text-sm text-red-200">{error}</p>}
          {message && <p className="rounded-lg border border-emerald-400/20 bg-emerald-400/10 p-3 text-sm text-emerald-200">{message}</p>}
          <button disabled={busy} className="flex w-full items-center justify-center gap-2 rounded-lg bg-brand-600 px-5 py-3.5 font-bold text-white shadow-neon transition hover:bg-brand-500 disabled:opacity-50">{busy ? 'Aguarde...' : mode === 'register' ? 'Criar conta' : mode === 'forgot' ? 'Enviar instruções' : 'Entrar'} <ArrowRight className="h-4 w-4" /></button>
        </form>
        <div className="mt-6 flex flex-wrap justify-between gap-3 text-sm text-silver-400">
          {mode === 'login' ? <><Link to="/cadastro" className="text-brand-300 hover:text-white">Criar conta</Link><Link to="/recuperar-senha" className="hover:text-white">Esqueci minha senha</Link></> : <Link to="/entrar" className="text-brand-300 hover:text-white">Voltar para entrar</Link>}
        </div>
        <p className="mt-7 flex items-center justify-center gap-2 border-t border-white/10 pt-5 text-xs text-silver-500"><ShieldCheck className="h-4 w-4" /> Seus dados são protegidos e não exibimos senhas.</p>
      </div>
    </section>
  );
}
