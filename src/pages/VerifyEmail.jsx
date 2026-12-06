import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2, MailCheck } from 'lucide-react';
import { verifyEmail, resendVerification } from '../lib/api.js';
import usePageTitle from '../lib/usePageTitle.js';
export default function VerifyEmail() {
  usePageTitle('Verificar e-mail'); const [params] = useSearchParams(); const token = params.get('token') || '';
  const [state, setState] = useState({ loading: Boolean(token), message: '', error: '' }); const [email, setEmail] = useState('');
  useEffect(() => { if (!token) return; verifyEmail(token).then((r) => setState({ loading: false, message: r.message, error: '' })).catch((e) => setState({ loading: false, message: '', error: e.message })); }, [token]);
  const resend = async (e) => { e.preventDefault(); try { const r = await resendVerification(email); setState({ loading: false, message: r.message, error: '' }); } catch (err) { setState({ loading: false, message: '', error: err.message }); } };
  return <section className="container-page grid min-h-[65vh] place-items-center py-14"><div className="panel w-full max-w-lg p-8 text-center"><MailCheck className="mx-auto h-12 w-12 text-brand-300"/><h1 className="mt-4 text-2xl font-bold">Confirmação de e-mail</h1>{state.loading ? <p className="mt-3 text-silver-400">Validando seu link...</p> : <>{state.message && <p className="mt-4 text-emerald-200">{state.message}</p>}{state.error && <p className="mt-4 text-red-200">{state.error}</p>}</>}<form onSubmit={resend} className="mt-6 space-y-3"><p className="text-sm text-silver-400">Precisa de outro link? Informe seu e-mail.</p><input className="form-control" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="seu@email.com" required/><button className="w-full rounded-lg border border-brand-400/40 px-4 py-3 text-sm font-bold text-brand-200 hover:bg-brand-500/10">Reenviar confirmação</button></form><Link className="mt-6 inline-block text-sm text-brand-300" to="/entrar">Ir para login</Link></div></section>;
}
