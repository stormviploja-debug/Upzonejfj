import { useState } from 'react';
import { ArrowRight, Eye, EyeOff, KeyRound, Lock, LogOut } from 'lucide-react';
import Logo from '../Logo.jsx';
import { Btn, Label, Msg, inputCls, useAction } from '../kit/Kit.jsx';
import { useCustomer } from '../../context/CustomerContext.jsx';
import { post } from '../../lib/api.js';
import usePageTitle from '../../lib/usePageTitle.js';

// Etapa obrigatória para quem entrou pelo Google e ainda não tem senha do UPZONE.
// A senha é digitada pelo próprio usuário (nunca preenchida automaticamente nem copiada do Google).
export default function SetPasswordGate() {
  usePageTitle('Defina sua senha');
  const { user, refresh, logout } = useCustomer();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const a = useAction();
  const out = useAction();

  const submit = async (e) => {
    e.preventDefault();
    if (password.length < 8) return a.setMsg({ ok: false, msg: 'Use uma senha com pelo menos 8 caracteres.' });
    if (password !== confirm) return a.setMsg({ ok: false, msg: 'As senhas não são iguais.' });
    const r = await a.run(() => post('/account/set-password', { password, confirm }));
    if (r) {
      setPassword(''); setConfirm('');
      await refresh(); // needs_password passa a falso e o acesso normal é liberado
    }
  };

  const type = show ? 'text' : 'password';
  return (
    <div className="grid min-h-screen place-items-center px-5 py-10">
      <form onSubmit={submit} className="panel fade-in w-full max-w-md space-y-4 p-6 sm:p-8" autoComplete="off">
        <div className="flex justify-center"><Logo /></div>
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-brand-300">SEGURANÇA DA CONTA · ETAPA OBRIGATÓRIA</p>
          <h1 className="mt-2 text-3xl font-bold">Defina sua senha</h1>
          <p className="mt-2 text-sm text-silver-300">Seu login social já criou sua conta. Defina uma senha para também acessar com e-mail, mantendo suas compras e benefícios.</p>
        </div>

        <Label text="E-mail da sua conta">
          <div className="relative">
            <input type="email" className={`${inputCls} cursor-not-allowed pr-10 opacity-80`} value={user?.email || ''} readOnly disabled aria-readonly="true" />
            <Lock className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-silver-400" aria-hidden="true" />
          </div>
        </Label>

        <Label text="Nova senha">
          <div className="relative">
            <input type={type} className={`${inputCls} pr-11`} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" minLength={8} maxLength={128} required />
            <button type="button" onClick={() => setShow((v) => !v)} aria-label={show ? 'Ocultar senhas' : 'Mostrar senhas'} className="absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-md text-silver-300 hover:text-white">
              {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </Label>

        <Label text="Confirme a senha">
          <input type={type} className={inputCls} value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" minLength={8} maxLength={128} required />
        </Label>

        <p className="text-xs text-silver-400">Use uma senha exclusiva com pelo menos 8 caracteres.</p>
        <Msg m={a.msg} />
        <Msg m={out.msg} />

        <Btn type="submit" busy={a.busy} className="w-full"><KeyRound className="h-4 w-4" aria-hidden="true" />Salvar senha e continuar<ArrowRight className="h-4 w-4" aria-hidden="true" /></Btn>
        <button type="button" disabled={a.busy || out.busy} onClick={() => out.run(() => logout())} className="tap inline-flex w-full items-center justify-center gap-2 rounded-md border border-silver-400/30 px-4 py-2.5 text-sm font-semibold text-silver-100 transition hover:border-brand-400 hover:bg-brand-500/10 disabled:opacity-60">
          <LogOut className="h-4 w-4" aria-hidden="true" />Sair da conta
        </button>
      </form>
    </div>
  );
}
