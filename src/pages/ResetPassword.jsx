import { useState } from 'react';
import { Link, useSearchParams, useNavigate } from 'react-router-dom';
import { KeyRound, CheckCircle2 } from 'lucide-react';
import { resetPassword } from '../lib/api.js';
import usePageTitle from '../lib/usePageTitle.js';

export default function ResetPassword() {
  usePageTitle('Redefinir senha');
  const [params] = useSearchParams(); const navigate = useNavigate();
  const token = params.get('token') || '';
  const [password, setPassword] = useState(''); const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [done, setDone] = useState(false);
  const submit = async (event) => {
    event.preventDefault(); setError('');
    if (!token) { setError('O link de redefinição não contém um token válido.'); return; }
    if (password.length < 10 || password.length > 128) { setError('Use uma senha entre 10 e 128 caracteres.'); return; }
    if (password !== confirm) { setError('As senhas não coincidem.'); return; }
    setBusy(true); try { await resetPassword({ token, password }); setDone(true); } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  return <section className="container-page grid min-h-[70vh] place-items-center py-14"><div className="panel w-full max-w-lg p-8"><KeyRound className="h-10 w-10 text-brand-300"/><h1 className="mt-4 text-2xl font-bold">Criar nova senha</h1><p className="mt-2 text-sm text-silver-400">Escolha uma senha forte para voltar a acessar sua conta.</p>{done ? <div className="mt-6"><CheckCircle2 className="h-8 w-8 text-emerald-300"/><p className="mt-3 text-emerald-200">Senha alterada com sucesso.</p><button onClick={() => navigate('/entrar',{replace:true})} className="mt-5 rounded-lg bg-brand-600 px-5 py-3 font-bold text-white">Ir para login</button></div> : <form onSubmit={submit} className="mt-6 space-y-4"><label className="block text-sm font-semibold">Nova senha<input className="form-control mt-2" type="password" autoComplete="new-password" minLength={10} maxLength={128} value={password} onChange={e=>setPassword(e.target.value)} required/></label><label className="block text-sm font-semibold">Confirmar senha<input className="form-control mt-2" type="password" autoComplete="new-password" minLength={10} maxLength={128} value={confirm} onChange={e=>setConfirm(e.target.value)} required/></label>{error&&<p className="text-sm text-red-200">{error}</p>}<button disabled={busy} className="w-full rounded-lg bg-brand-600 px-5 py-3 font-bold text-white disabled:opacity-50">{busy?'Salvando...':'Redefinir senha'}</button></form>}<Link to="/entrar" className="mt-6 inline-block text-sm text-brand-300">Voltar para entrar</Link></div></section>;
}
