import { useState } from 'react';
import ConfirmDialog, { DeleteBtn } from '../../components/kit/ConfirmDialog.jsx';
import { Async, Badge, Btn, Msg, inputCls, useAction } from '../../components/kit/Kit.jsx';
import { H1, Pager, TableWrap, Td, Th } from '../../components/kit/Admin.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import useAsync from '../../lib/useAsync.js';
import { del, get, put } from '../../lib/api.js';
import { dt } from '../../lib/money.js';

// Janela para o administrador trocar o e-mail de uma conta (o cliente só vê o e-mail no perfil).
function EmailDialog({ c, onClose, onSaved }) {
  const [email, setEmail] = useState(c.email || '');
  const a = useAction();
  const salvar = async () => { const r = await a.run(() => put(`/admin/customers/${c.id}/email`, { email })); if (r) onSaved(); };
  return (
    <div className="fixed inset-0 z-[70] grid place-items-end bg-ink-950/80 p-3 backdrop-blur-sm sm:place-items-center sm:p-6" onMouseDown={(e) => { if (e.target === e.currentTarget && !a.busy) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-labelledby="email-title" className="fade-in w-full max-w-md space-y-3 rounded-2xl border border-brand-400/30 bg-ink-900 p-5 shadow-2xl sm:p-6">
        <h2 id="email-title" className="text-lg font-bold text-white">Alterar e-mail</h2>
        <p className="text-sm text-silver-300">Conta de <strong>{c.name}</strong> (#{c.id}). O novo e-mail volta a ficar como não verificado e links de verificação/redefinição enviados ao e-mail antigo deixam de valer.</p>
        <input type="email" className={inputCls} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="novo@email.com" maxLength={254} autoFocus />
        <Msg m={a.msg} />
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Btn variant="ghost" disabled={a.busy} onClick={onClose}>Cancelar</Btn>
          <Btn busy={a.busy} onClick={salvar}>Salvar e-mail</Btn>
        </div>
      </div>
    </div>
  );
}

export default function ClientesAdmin() {
  const { can } = useAuth();
  const [f, setF] = useState({ q: '', page: 1 });
  const state = useAsync(() => get(`/admin/customers?${new URLSearchParams({ q: f.q, page: f.page })}`), [f.q, f.page]);
  const a = useAction();
  const [emailDe, setEmailDe] = useState(null); // cliente cujo e-mail está sendo alterado
  const [excluir, setExcluir] = useState(null); // cliente a excluir
  const [exErr, setExErr] = useState('');
  const [exBusy, setExBusy] = useState(false);
  const confirmarExclusao = async () => {
    setExBusy(true); setExErr('');
    try { const r = await del(`/admin/customers/${excluir.id}`); setExcluir(null); a.setMsg({ ok: true, msg: r.mode === 'removed' ? 'Conta excluída.' : 'Conta excluída. Os dados pessoais foram removidos e o histórico de pedidos foi preservado.' }); state.reload(); }
    catch (e) { setExErr(e.message); } finally { setExBusy(false); }
  };
  const toggle = async (c) => { if (window.confirm(c.status === 'active' ? `Bloquear ${c.name}? A sessão será encerrada.` : `Desbloquear ${c.name}?`)) { await a.run(() => put(`/admin/customers/${c.id}`, { status: c.status === 'active' ? 'blocked' : 'active' }), 'Cliente atualizado.'); state.reload(); } };
  return (
    <div>
      <H1>Clientes</H1>
      <input className={`${inputCls} mb-3 sm:max-w-sm`} placeholder="Buscar por nome ou e-mail" value={f.q} onChange={(e) => setF({ q: e.target.value, page: 1 })} />
      <Msg m={a.msg} />
      <Async state={state}>{(d) => (<>
        <TableWrap><thead><tr><Th>ID</Th><Th>Nome</Th><Th>E-mail</Th><Th>Discord</Th><Th>Cadastro</Th><Th>Último acesso</Th><Th>Situação</Th><Th /></tr></thead>
          <tbody className="divide-y divide-silver-400/10">{d.customers.map((c) => <tr key={c.id}><Td>{c.id}</Td><Td>{c.name}</Td><Td>{c.email || '—'} {c.email_verified ? <Badge tone="green">verificado</Badge> : null}</Td><Td>{c.discord_username || '—'}</Td><Td>{dt(c.created_at)}</Td><Td>{dt(c.last_login_at) || '—'}</Td><Td><Badge tone={c.status === 'active' ? 'green' : 'red'}>{c.status === 'active' ? 'Ativo' : 'Bloqueado'}</Badge></Td><Td>{can('clientes.editar') && <div className="flex flex-wrap gap-2"><Btn variant="ghost" onClick={() => toggle(c)}>{c.status === 'active' ? 'Bloquear' : 'Desbloquear'}</Btn><Btn variant="ghost" onClick={() => setEmailDe(c)}>Alterar e-mail</Btn><DeleteBtn onClick={() => { setExErr(''); setExcluir(c); }} /></div>}</Td></tr>)}</tbody></TableWrap>
        <Pager page={d.page} size={d.size} total={d.total} onPage={(p) => setF({ ...f, page: p })} />
      </>)}</Async>
      {emailDe && <EmailDialog c={emailDe} onClose={() => setEmailDe(null)} onSaved={() => { setEmailDe(null); a.setMsg({ ok: true, msg: 'E-mail atualizado.' }); state.reload(); }} />}
      <ConfirmDialog open={Boolean(excluir)} title="Excluir esta conta?" confirmLabel="Excluir conta" busy={exBusy} error={exErr} onConfirm={confirmarExclusao} onCancel={() => setExcluir(null)}>
        <p>A conta de <strong>{excluir?.name}</strong>{excluir?.email ? ` (${excluir.email})` : ''} será encerrada e a pessoa não poderá mais entrar. Esta ação não pode ser desfeita.</p>
        <p>Se a conta tiver pedidos, VIP ou tickets, os dados pessoais são removidos e o histórico financeiro é mantido sem identificação. Um VIP ativo é cancelado.</p>
      </ConfirmDialog>
    </div>
  );
}
