import { useState } from 'react';
import { Async, Badge, Btn, Card, Label, Msg, inputCls, useAction } from '../../components/kit/Kit.jsx';
import { H1, TableWrap, Td, Th } from '../../components/kit/Admin.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import useAsync from '../../lib/useAsync.js';
import { del, get, post, put } from '../../lib/api.js';

const PERM_LABEL = { 'clientes.ver': 'Visualizar clientes', 'clientes.editar': 'Editar clientes', 'produtos.gerenciar': 'Gerenciar produtos', 'estoque.gerenciar': 'Gerenciar estoque', 'pedidos.gerenciar': 'Gerenciar pedidos', 'pagamentos.aprovar': 'Aprovar pagamentos', 'vips.gerenciar': 'Gerenciar VIPs', 'cupons.gerenciar': 'Gerenciar cupons', 'tickets.gerenciar': 'Gerenciar tickets', 'notificacoes.criar': 'Criar notificações', 'admins.gerenciar': 'Gerenciar administradores', 'configuracoes.gerenciar': 'Gerenciar configurações', 'estatisticas.ver': 'Visualizar estatísticas', 'logs.ver': 'Consultar logs' };
const empty = { id: null, username: '', password: '', email: '', discord_id: '', display_name: '', avatar_url: '', color: '#2563eb', emoji: '', role_title: '', permissions: [], blocked: false };

export default function AdminsAdmin() {
  const { admin } = useAuth();
  const state = useAsync(() => get('/admin/admins'), []);
  const [f, setF] = useState(null);
  const a = useAction();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const toggle = (p) => setF({ ...f, permissions: f.permissions.includes(p) ? f.permissions.filter((x) => x !== p) : [...f.permissions, p] });
  const save = async (e) => {
    e.preventDefault();
    const body = { ...f }; if (f.id && !f.password) delete body.password;
    const r = await a.run(() => (f.id ? put(`/admin/admins/${f.id}`, body) : post('/admin/admins', body)), 'Administrador salvo.');
    if (r) { setF(null); state.reload(); }
  };
  const remove = async (x) => { if (window.confirm(`Remover ${x.display_name}?`)) { const r = await a.run(() => del(`/admin/admins/${x.id}`), 'Administrador removido.'); if (r) state.reload(); } };
  return (
    <div className="space-y-5">
      <H1>Administradores</H1>
      <p className="text-sm text-silver-400">Para entrar com Discord ou Google, o administrador precisa ser cadastrado aqui com o Discord ID e/ou o e-mail da conta Google (nada é criado automaticamente). A conta do proprietário é definida no servidor, não aparece aqui e não pode ser editada, bloqueada ou removida por ninguém.{!admin?.owner && ' Somente o proprietário concede a permissão “Gerenciar administradores”.'}</p>
      <Msg m={a.msg} />
      <Btn onClick={() => setF({ ...empty })}>Novo administrador</Btn>
      {f && (<Card><form onSubmit={save} className="grid gap-3 md:grid-cols-2">
        <Label text="Usuário (login)"><input className={inputCls} value={f.username} onChange={set('username')} disabled={Boolean(f.id)} required /></Label>
        <Label text={f.id ? 'Nova senha (deixe vazio para manter)' : 'Senha (mín. 10 caracteres)'}><input type="password" className={inputCls} value={f.password} onChange={set('password')} minLength={f.id && !f.password ? 0 : 10} required={!f.id} autoComplete="new-password" /></Label>
        <Label text="E-mail (login e Google)"><input type="email" className={inputCls} value={f.email || ''} onChange={set('email')} placeholder="opcional" autoComplete="off" /></Label>
        <Label text="Discord ID (login com Discord)"><input className={inputCls} value={f.discord_id || ''} onChange={set('discord_id')} placeholder="somente números" inputMode="numeric" autoComplete="off" /></Label>
        {f.id && f.google_linked && <p className="flex items-center gap-3 text-sm text-silver-300 md:col-span-2">Google já vinculado a esta conta. <Btn variant="ghost" onClick={() => setF({ ...f, unlink_google: true, google_linked: false })}>Desvincular Google</Btn></p>}
        <Label text="Nome exibido"><input className={inputCls} value={f.display_name} onChange={set('display_name')} required /></Label>
        <Label text="Cargo"><input className={inputCls} value={f.role_title || ''} onChange={set('role_title')} /></Label>
        <Label text="Emoji"><input className={inputCls} value={f.emoji || ''} onChange={set('emoji')} maxLength={8} /></Label>
        <Label text="Cor"><input type="color" className="h-10 w-full rounded-md bg-ink-900" value={f.color || '#2563eb'} onChange={set('color')} /></Label>
        <div className="md:col-span-2"><Label text="Avatar (link https)"><input className={inputCls} value={f.avatar_url || ''} onChange={set('avatar_url')} /></Label></div>
        <fieldset className="md:col-span-2"><legend className="mb-2 text-sm font-semibold">Permissões</legend><div className="grid gap-2 sm:grid-cols-2">{Object.entries(PERM_LABEL).map(([k, v]) => <label key={k} className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-brand-500" checked={f.permissions.includes(k)} onChange={() => toggle(k)} disabled={k === 'admins.gerenciar' && !admin?.owner} /> {v}</label>)}</div></fieldset>
        {f.id && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.blocked} onChange={set('blocked')} className="accent-brand-500" /> Bloqueado</label>}
        <div className="flex gap-2 md:col-span-2"><Btn type="submit" busy={a.busy}>Salvar</Btn><Btn variant="ghost" onClick={() => setF(null)}>Cancelar</Btn></div>
      </form></Card>)}
      <Async state={state}>{(d) => (<TableWrap><thead><tr><Th>Administrador</Th><Th>Login</Th><Th>Entrada por</Th><Th>Cargo</Th><Th>Permissões</Th><Th>Situação</Th><Th /></tr></thead>
        <tbody className="divide-y divide-silver-400/10">{d.admins.length === 0 ? <tr><Td>Nenhum administrador secundário.</Td></tr> : d.admins.map((x) => <tr key={x.id}><Td><span style={x.color ? { color: x.color } : undefined}>{x.emoji} {x.display_name}</span></Td><Td>{x.username}{x.email && <><br /><span className="text-xs text-silver-400">{x.email}</span></>}</Td><Td className="text-xs text-silver-300">{[x.discord_id && 'Discord', (x.email || x.google_linked) && 'Google', 'senha'].filter(Boolean).join(' · ')}</Td><Td>{x.role_title || '—'}</Td><Td className="max-w-xs text-xs text-silver-400">{x.permissions.map((p) => PERM_LABEL[p]).join(', ') || 'nenhuma'}</Td><Td><Badge tone={x.blocked ? 'red' : 'green'}>{x.blocked ? 'Bloqueado' : 'Ativo'}</Badge></Td><Td><div className="flex gap-2"><Btn variant="ghost" onClick={() => setF({ ...empty, ...x, password: '' })}>Editar</Btn><Btn variant="danger" onClick={() => remove(x)}>Remover</Btn></div></Td></tr>)}</tbody></TableWrap>)}</Async>
    </div>
  );
}
