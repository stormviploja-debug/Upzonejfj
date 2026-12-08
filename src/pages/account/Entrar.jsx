import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import Logo from '../../components/Logo.jsx';
import { Btn, Label, Msg, inputCls, useAction } from '../../components/kit/Kit.jsx';
import { useCustomer } from '../../context/CustomerContext.jsx';
import usePageTitle from '../../lib/usePageTitle.js';
import { get, post } from '../../lib/api.js';

const ERROS = {
  oauth: 'Não foi possível concluir o login pelo provedor. Tente novamente.',
  bloqueado: 'Esta conta está bloqueada.',
  muitas: 'Muitas tentativas. Aguarde alguns minutos e tente novamente.',
  'ja-vinculado': 'Este e-mail já está ligado a outra conta do mesmo provedor. Entre com e-mail e senha ou use o outro método.',
};

export default function Entrar() {
  usePageTitle('Entrar');
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const voltar = sp.get('voltar')?.startsWith('/') && !sp.get('voltar').startsWith('//') ? sp.get('voltar') : '/conta';
  const { login, register, status } = useCustomer();
  const [mode, setMode] = useState('login'); // login | register | forgot
  const [f, setF] = useState({ name: '', email: '', password: '' });
  const [providers, setProviders] = useState(null);
  const [oauthMsg, setOauthMsg] = useState('');
  const a = useAction();
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));

  useEffect(() => { get('/auth/providers').then(setProviders).catch(() => setProviders({})); }, []);
  useEffect(() => { if (status === 'in') nav(voltar, { replace: true }); }, [status, nav, voltar]);

  // Os botões ficam sempre visíveis. Se o servidor informar que o provedor não tem credenciais, avisa em vez de abrir uma página de erro.
  const oauthClick = (key, label) => (e) => {
    if (providers && providers[key] === false) {
      e.preventDefault();
      setOauthMsg(`O login com ${label} ainda não está configurado neste servidor. Use e-mail e senha.`);
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    if (mode === 'login') await a.run(() => login(f.email, f.password));
    else if (mode === 'register') {
      const r = await a.run(() => register(f));
      if (r?.verification === 'indisponivel') a.setMsg({ ok: true, msg: 'Conta criada. A confirmação por e-mail ainda não está ativa no servidor.' });
    } else await a.run(() => post('/account/forgot', { email: f.email }), 'Se o e-mail existir, enviamos o link para redefinir a senha.');
  };

  return (
    <div className="grid min-h-screen place-items-center px-5 py-10">
      <form onSubmit={submit} className="panel fade-in w-full max-w-md space-y-4 p-6 sm:p-8">
        <Link to="/" className="flex justify-center"><Logo /></Link>
        <h1 className="text-center text-xl font-bold">{mode === 'login' ? 'Entrar na sua conta' : mode === 'register' ? 'Criar conta' : 'Recuperar senha'}</h1>
        {sp.get('erro') && <Msg m={{ ok: false, msg: ERROS[sp.get('erro')] || 'Erro ao entrar.' }} />}

        {mode !== 'forgot' && (
          <div className="grid gap-2">
            <a href="/api/auth/discord/start" onClick={oauthClick('discord', 'Discord')} className="tap inline-flex items-center justify-center rounded-md bg-[#5865F2] px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90">Continuar com Discord</a>
            <a href="/api/auth/google/start" onClick={oauthClick('google', 'Google')} className="tap inline-flex items-center justify-center rounded-md bg-white px-4 py-2.5 text-sm font-semibold text-ink-950 hover:opacity-90">Continuar com Google</a>
            {oauthMsg && <Msg m={{ ok: false, msg: oauthMsg }} />}
            <p className="text-center text-xs text-silver-400">ou use seu e-mail</p>
          </div>
        )}

        {mode === 'register' && <Label text="Nome"><input className={inputCls} value={f.name} onChange={set('name')} autoComplete="name" required minLength={2} /></Label>}
        <Label text="E-mail"><input type="email" className={inputCls} value={f.email} onChange={set('email')} autoComplete="email" required /></Label>
        {mode !== 'forgot' && <Label text="Senha"><input type="password" className={inputCls} value={f.password} onChange={set('password')} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required minLength={mode === 'register' ? 8 : 1} /></Label>}
        <Msg m={a.msg} />
        <Btn type="submit" busy={a.busy} className="w-full">{mode === 'login' ? 'Entrar' : mode === 'register' ? 'Criar conta' : 'Enviar link'}</Btn>

        <div className="flex flex-wrap justify-between gap-2 text-sm text-silver-400">
          {mode !== 'login' && <button type="button" className="hover:text-white" onClick={() => setMode('login')}>Já tenho conta</button>}
          {mode !== 'register' && <button type="button" className="hover:text-white" onClick={() => setMode('register')}>Criar conta</button>}
          {mode === 'login' && <button type="button" className="hover:text-white" onClick={() => setMode('forgot')}>Esqueci a senha</button>}
        </div>
      </form>
    </div>
  );
}
