import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Logo from '../../components/Logo.jsx';
import { Btn, Label, Msg, inputCls, useAction } from '../../components/kit/Kit.jsx';
import { post } from '../../lib/api.js';

// mode="reset": nova senha com token do e-mail · mode="verify": confirma o e-mail com token
export default function Redefinir({ mode }) {
  const [sp] = useSearchParams();
  const token = sp.get('token') || '';
  const [password, setPassword] = useState('');
  const a = useAction();
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (mode === 'verify' && token) a.run(() => post('/account/verify-email', { token }), 'E-mail confirmado com sucesso.').then((r) => r && setDone(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = async (e) => { e.preventDefault(); const r = await a.run(() => post('/account/reset', { token, password }), 'Senha alterada. Entre com a nova senha.'); if (r) setDone(true); };

  return (
    <div className="grid min-h-screen place-items-center px-5">
      <form onSubmit={submit} className="panel w-full max-w-md space-y-4 p-6 sm:p-8">
        <div className="flex justify-center"><Logo /></div>
        <h1 className="text-center text-xl font-bold">{mode === 'verify' ? 'Confirmação de e-mail' : 'Nova senha'}</h1>
        {!token && <Msg m={{ ok: false, msg: 'Link inválido: falta o código.' }} />}
        {mode === 'reset' && !done && <Label text="Nova senha (mín. 8 caracteres)"><input type="password" className={inputCls} value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} required autoComplete="new-password" /></Label>}
        <Msg m={a.msg} />
        {mode === 'reset' && !done && <Btn type="submit" busy={a.busy} className="w-full" disabled={!token}>Salvar senha</Btn>}
        <Link to="/conta/entrar" className="block text-center text-sm text-brand-300 underline">Ir para o login</Link>
      </form>
    </div>
  );
}
