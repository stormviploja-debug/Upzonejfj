import { useRef, useState } from 'react';
import { ArrowRight, Crown, Eraser, ImagePlus, Plus, ScrollText, Trash2 } from 'lucide-react';
import { Async, Badge, Btn, Card, Label, Msg, inputCls, statusTone, useAction } from '../../components/kit/Kit.jsx';
import { H1, TableWrap, Td, Th } from '../../components/kit/Admin.jsx';
import ConfirmDialog, { DeleteBtn } from '../../components/kit/ConfirmDialog.jsx';
import useAsync from '../../lib/useAsync.js';
import { del, get, post, put, request } from '../../lib/api.js';
import { groupPlans } from '../../lib/vipGroups.js';
import { durLabel, optName } from '../../components/shop/VipCheckout.jsx';
import { brl, dt, day, fromCents, toCents } from '../../lib/money.js';

const empty = { id: null, name: '', description: '', price: '', duration_days: '30', benefits: '', discord_role_id: '', active: true, requires_game_id: true };


const emptyOpt = { id: null, name: '', option_label: '', duration_days: '30', price: '', sort_order: '0', active: true };
const PRESETS = [10, 15, 20, 30, 60, 90]; // atalhos de preenchimento; qualquer outro valor pode ser digitado

// Imagem do VIP: enviar, trocar ou remover. Vale para todas as durações do mesmo VIP.
function VipImage({ group, onChanged }) {
  const ref = useRef(null);
  const a = useAction();
  const send = async (e) => {
    const file = e.target.files?.[0]; e.target.value = '';
    if (!file) return;
    const form = new FormData(); form.set('name', group.name); form.set('file', file);
    const r = await a.run(() => request('/admin/vip/image', { method: 'POST', form }), 'Imagem salva.');
    if (r) onChanged();
  };
  const remove = async () => { if (!window.confirm('Remover a imagem deste VIP?')) return; const r = await a.run(() => request(`/admin/vip/image?name=${encodeURIComponent(group.name)}`, { method: 'DELETE' }), 'Imagem removida.'); if (r) onChanged(); };
  return (
    <div className="space-y-2">
      <div className="relative aspect-[16/10] w-full overflow-hidden rounded-xl border border-silver-400/15 bg-ink-950">
        {group.image_url ? <img src={group.image_url} alt={`Imagem de ${group.name}`} className="h-full w-full object-cover" /> : <div className="grid h-full place-items-center text-silver-500"><Crown className="h-10 w-10" aria-hidden="true" /></div>}
      </div>
      <input ref={ref} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={send} aria-label={`Escolher imagem de ${group.name}`} />
      <div className="flex flex-wrap gap-2">
        <Btn variant="ghost" busy={a.busy} onClick={() => ref.current?.click()}><ImagePlus className="h-4 w-4" />{group.image_url ? 'Trocar imagem' : 'Adicionar imagem'}</Btn>
        {group.image_url && <Btn variant="danger" disabled={a.busy} onClick={remove}><Trash2 className="h-4 w-4" />Remover</Btn>}
      </div>
      <Msg m={a.msg} />
      <p className="text-xs text-silver-400">JPG, PNG ou WEBP até 5 MB. Proporção 16:10 fica melhor.</p>
    </div>
  );
}

export default function VipAdmin() {
  const state = useAsync(() => get('/admin/vip'), []);
  const [g, setG] = useState(null); // formulário do VIP (dados comuns a todas as durações)
  const [o, setO] = useState(null); // formulário de uma duração/opção
  const a = useAction();
  const [rm, setRm] = useState(null); // duração aguardando confirmação de exclusão
  const rmAct = useAction();
  const [clearOpen, setClearOpen] = useState(false); // janela de confirmação de "Limpar logs de assinatura"
  const clearAct = useAction();
  const confirmClear = async () => {
    const r = await clearAct.run(() => del('/admin/vip/logs'));
    if (!r) return; // o erro aparece dentro da janela; ela continua aberta
    a.setMsg({ ok: true, msg: r.cleared ? `Logs de assinatura limpos (${r.cleared} registro(s) removido(s) da lista).` : 'Não havia logs de assinatura para limpar.' });
    setClearOpen(false); state.reload();
  };
  const setg = (k) => (e) => setG({ ...g, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const seto = (k) => (e) => setO({ ...o, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const common = (src) => ({ name: src.name, description: src.description || '', benefits: src.benefits || [], discord_role_id: src.discord_role_id || '', requires_game_id: src.requires_game_id !== 0 && src.requires_game_id !== false });
  const optBody = (base, f) => {
    const price_cents = toCents(f.price);
    if (price_cents === null) { a.setMsg({ ok: false, msg: 'Preço inválido.' }); return null; }
    const days = Number(f.duration_days);
    if (!Number.isInteger(days) || days < 1) { a.setMsg({ ok: false, msg: 'Informe a duração em dias (número inteiro, mínimo 1).' }); return null; }
    return { ...common(base), price_cents, duration_days: days, option_label: f.option_label.trim(), sort_order: Number(f.sort_order) || 0, active: f.active };
  };
  const saveGroup = async (e) => {
    e.preventDefault();
    const benefits = g.benefits.split('\n').map((x) => x.trim()).filter(Boolean);
    if (g.mode === 'new') {
      const body = optBody({ name: g.name.trim(), description: g.description, benefits, discord_role_id: g.discord_role_id, requires_game_id: g.requires_game_id }, g.opt);
      if (!body) return;
      const r = await a.run(() => post('/admin/vip/plans', body), 'VIP criado. Agora você pode adicionar a imagem e outras durações.');
      if (r) { setG(null); state.reload(); }
    } else {
      const r = await a.run(() => put('/admin/vip/group', { name: g.orig, new_name: g.name.trim(), description: g.description, benefits, discord_role_id: g.discord_role_id, requires_game_id: g.requires_game_id }), 'VIP atualizado.');
      if (r) { setG(null); state.reload(); }
    }
  };
  const saveOpt = async (e) => {
    e.preventDefault();
    const body = optBody(o.base, o);
    if (!body) return;
    const r = await a.run(() => (o.id ? put(`/admin/vip/plans/${o.id}`, body) : post('/admin/vip/plans', body)), o.id ? 'Duração salva.' : 'Duração adicionada.');
    if (r) { setO(null); state.reload(); }
  };
  const cancel = async (s) => { if (window.confirm(`Cancelar o VIP de ${s.name}? O cargo do Discord será removido, se configurado.`)) { const r = await a.run(() => post(`/admin/vip/subscriptions/${s.id}/cancel`), 'VIP cancelado.'); if (r) state.reload(); } };
  const expire = async () => { const r = await a.run(() => post('/admin/vip/expire')); if (r) { a.setMsg({ ok: true, msg: `${r.expired} VIP(s) vencido(s) processado(s).` }); state.reload(); } };
  const confirmRemove = async () => {
    const r = await rmAct.run(() => del(`/admin/vip/plans/${rm.id}`));
    if (!r) return; // o erro aparece dentro da janela; ela continua aberta
    if (o?.id === rm.id) setO(null);
    a.setMsg({ ok: true, msg: `Duração ${optName(rm)} de ${rm.name} excluída.${r.history_preserved ? ' Os pedidos e as assinaturas antigas foram preservados.' : ''}` });
    setRm(null); state.reload();
  };
  const startNew = () => { setO(null); setG({ mode: 'new', orig: '', name: '', description: '', benefits: '', discord_role_id: '', requires_game_id: true, opt: { ...emptyOpt } }); };
  const startEdit = (grp) => { setO(null); const p = grp.options[0]; setG({ mode: 'edit', orig: grp.name, name: grp.name, description: grp.description || '', benefits: (grp.benefits || []).join('\n'), discord_role_id: p.discord_role_id || '', requires_game_id: p.requires_game_id !== 0 }); };
  const optForm = (f, set) => (
    <div className="grid gap-3 sm:grid-cols-2">
      <Label text="Nome da opção (opcional, ex.: Mensal)"><input className={inputCls} value={f.option_label} onChange={set('option_label')} maxLength={40} placeholder="Vazio = mostra “N dias”" /></Label>
      <Label text="Preço (R$)"><input className={inputCls} value={f.price} onChange={set('price')} inputMode="decimal" required placeholder="20,00" /></Label>
      <div>
        <Label text="Duração (dias)"><input type="number" min="1" max="3650" className={inputCls} value={f.duration_days} onChange={set('duration_days')} required /></Label>
        <div className="mt-2 flex flex-wrap gap-1.5" aria-label="Atalhos de duração">{PRESETS.map((n) => <button key={n} type="button" className="rounded-full border border-silver-400/25 px-2.5 py-1 text-xs text-silver-200 hover:border-brand-400 hover:text-white" onClick={() => set('duration_days')({ target: { value: String(n), type: 'text' } })}>{n} dias</button>)}</div>
      </div>
      <Label text="Ordem de exibição (menor aparece primeiro)"><input type="number" className={inputCls} value={f.sort_order} onChange={set('sort_order')} /></Label>
      <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={f.active} onChange={set('active')} className="accent-brand-500" /> Opção ativa (aparece na loja)</label>
    </div>
  );
  return (
    <div className="space-y-6">
      <H1>VIP</H1><Msg m={a.msg} />
      <div className="flex flex-wrap gap-2"><Btn onClick={startNew}><Plus className="h-4 w-4" />Novo VIP</Btn><Btn variant="ghost" busy={a.busy} onClick={expire}>Processar vencimentos agora</Btn></div>
      {g && (<Card><form onSubmit={saveGroup} className="space-y-4">
        <h2 className="text-lg font-bold">{g.mode === 'new' ? 'Novo VIP' : `Editar VIP: ${g.orig}`}</h2>
        <div className="grid gap-3 md:grid-cols-2">
          <Label text="Nome do VIP"><input className={inputCls} value={g.name} onChange={setg('name')} required minLength={2} maxLength={80} /></Label>
          <Label text="ID do cargo no Discord (opcional)"><input className={inputCls} value={g.discord_role_id} onChange={setg('discord_role_id')} inputMode="numeric" /></Label>
          <div className="md:col-span-2"><Label text="Descrição"><textarea className={inputCls} rows={3} maxLength={1000} value={g.description} onChange={setg('description')} /></Label></div>
          <div className="md:col-span-2"><Label text="Benefícios (um por linha)"><textarea className={inputCls} rows={4} value={g.benefits} onChange={setg('benefits')} /></Label></div>
          <label className="flex items-center gap-2 text-sm md:col-span-2"><input type="checkbox" checked={g.requires_game_id} onChange={setg('requires_game_id')} className="accent-brand-500" /> Exigir ID do jogo na compra</label>
        </div>
        {g.mode === 'new' && (<div className="space-y-3 rounded-xl border border-silver-400/15 p-4"><p className="text-sm font-semibold text-white">Primeira duração</p>{optForm(g.opt, (k) => (e) => setG({ ...g, opt: { ...g.opt, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value } }))}</div>)}
        {g.mode === 'edit' && <p className="text-xs text-silver-400">Nome, descrição, benefícios, cargo e ID do jogo valem para todas as durações deste VIP. Preço e duração são editados em cada opção.</p>}
        <div className="flex gap-2"><Btn type="submit" busy={a.busy}>Salvar</Btn><Btn variant="ghost" onClick={() => setG(null)}>Cancelar</Btn></div>
      </form></Card>)}
      <Async state={state}>{(d) => { const groups = groupPlans(d.plans); return (<>
        {d.visual === false && <Msg m={{ ok: false, msg: 'Aplique a migração 0008 (npm run db:migrate:remote) para liberar imagens, nome de opção e ordem das durações. O restante continua funcionando.' }} />}
        {groups.length === 0 && <Card><p className="text-sm text-silver-300">Nenhum VIP cadastrado. Clique em “Novo VIP”.</p></Card>}
        <div className="grid gap-5 xl:grid-cols-2">{groups.map((grp) => (
          <Card key={grp.key} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-[200px_1fr]">
              {d.visual !== false ? <VipImage group={grp} onChanged={state.reload} /> : <div className="grid aspect-[16/10] place-items-center rounded-xl border border-silver-400/15 text-silver-500"><Crown className="h-10 w-10" /></div>}
              <div className="min-w-0 space-y-2">
                <h2 className="font-display text-xl font-bold text-white [overflow-wrap:anywhere]">{grp.name}</h2>
                {grp.description && <p className="text-sm text-silver-300 [overflow-wrap:anywhere]">{grp.description}</p>}
                {grp.benefits.length > 0 && <p className="text-xs text-silver-400">{grp.benefits.length} benefício(s)</p>}
                <Btn variant="ghost" onClick={() => startEdit(grp)}>Editar VIP</Btn>
              </div>
            </div>
            <div className="overflow-x-auto rounded-xl border border-silver-400/10">
              <table className="min-w-full text-sm"><thead><tr><Th>Opção</Th><Th>Duração</Th><Th>Preço</Th><Th>Ordem</Th><Th>Situação</Th><Th /></tr></thead>
                <tbody className="divide-y divide-silver-400/10">{grp.options.map((p) => <tr key={p.id}><Td>{optName(p)}</Td><Td>{durLabel(p.duration_days)}</Td><Td>{fromCents(p.price_cents)}</Td><Td>{p.sort_order ?? 0}</Td><Td><Badge tone={p.active ? 'green' : 'gray'}>{p.active ? 'Ativa' : 'Inativa'}</Badge></Td>
                  <Td><div className="flex flex-wrap gap-2"><Btn variant="ghost" onClick={() => { setG(null); setO({ id: p.id, base: p, group: grp.name, option_label: p.option_label || '', duration_days: String(p.duration_days), price: fromCents(p.price_cents), sort_order: String(p.sort_order ?? 0), active: Boolean(p.active) }); }}>Editar</Btn><DeleteBtn onClick={() => { rmAct.setMsg(null); setRm(p); }} /></div></Td></tr>)}</tbody></table>
            </div>
            <Btn variant="ghost" onClick={() => { setG(null); setO({ ...emptyOpt, base: grp.options[0], group: grp.name }); }}><Plus className="h-4 w-4" />Adicionar duração</Btn>
            {o && o.group === grp.name && (
              <form onSubmit={saveOpt} className="space-y-3 rounded-xl border border-brand-400/30 bg-brand-500/5 p-4">
                <p className="text-sm font-semibold text-white">{o.id ? 'Editar duração' : 'Nova duração'} · {grp.name}</p>
                {optForm(o, seto)}
                <div className="flex gap-2"><Btn type="submit" busy={a.busy}>Salvar duração</Btn><Btn variant="ghost" onClick={() => setO(null)}>Cancelar</Btn></div>
              </form>
            )}
          </Card>))}</div>
        <h2 className="text-lg font-bold">Assinaturas</h2>
        <TableWrap><thead><tr><Th>Cliente</Th><Th>Plano</Th><Th>Início</Th><Th>Vencimento</Th><Th>Cargo sincronizado</Th><Th>Status</Th><Th /></tr></thead>
          <tbody className="divide-y divide-silver-400/10">{d.subscriptions.map((s) => <tr key={s.id}><Td>{s.name}<br /><span className="text-xs text-silver-400">{s.email}</span></Td><Td>{s.plan}</Td><Td>{day(s.starts_at)}</Td><Td>{day(s.expires_at)}</Td><Td>{s.role_synced ? 'Sim' : 'Não'}</Td><Td><Badge tone={statusTone(s.status)}>{s.status}</Badge></Td><Td>{s.status === 'active' && <Btn variant="danger" onClick={() => cancel(s)}>Cancelar</Btn>}</Td></tr>)}</tbody></TableWrap>
        <section aria-label="Logs de assinatura" className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex items-start gap-3">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-brand-500/15 text-brand-300"><ScrollText className="h-5 w-5" aria-hidden="true" /></span>
              <div>
                <h2 className="text-lg font-bold">Logs de assinatura</h2>
                <p className="text-sm text-silver-400">{d.renewals.length > 0 ? `${d.renewals.length} registro(s) de ativação e renovação, do mais recente ao mais antigo.` : 'Ativações e renovações de VIP aparecem aqui.'}</p>
              </div>
            </div>
            <button type="button" onClick={() => { clearAct.setMsg(null); setClearOpen(true); }} disabled={d.renewals.length === 0}
              className="tap inline-flex items-center justify-center gap-1.5 rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2.5 text-sm font-semibold text-red-300 transition hover:border-red-400 hover:bg-red-500/20 disabled:cursor-not-allowed disabled:opacity-40">
              <Eraser className="h-4 w-4" aria-hidden="true" />Limpar logs
            </button>
          </div>
          {d.renewals.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-brand-400/25 p-8 text-center text-sm text-silver-300">Nenhum log de assinatura para mostrar.</div>
          ) : (
            <ul className="grid gap-3 lg:grid-cols-2">{d.renewals.map((r) => (
              <li key={r.id} className="panel overflow-hidden p-0 transition hover:border-brand-400/40">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-brand-400/15 bg-gradient-to-r from-brand-900/60 to-ink-800/40 px-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate font-display text-base font-bold text-white">{r.customer_name || 'Cliente removido'}</p>
                    {r.customer_email && <p className="truncate text-xs text-silver-400">{r.customer_email}</p>}
                  </div>
                  <div className="flex items-center gap-2"><Badge tone="green">+{r.days_added} {Number(r.days_added) === 1 ? 'dia' : 'dias'}</Badge><Badge tone={r.previous_expires_at ? 'blue' : 'amber'}>{r.previous_expires_at ? 'Renovação' : 'Ativação'}</Badge></div>
                </div>
                <div className="space-y-3 px-4 py-3">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-silver-100"><Crown className="h-4 w-4 text-brand-300" aria-hidden="true" />VIP {r.plan || '—'}</span>
                    <span className="text-xs text-silver-400">Assinatura #{r.subscription_id}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="rounded-lg bg-ink-900/70 px-3 py-1.5 text-silver-300">{r.previous_expires_at ? day(r.previous_expires_at) : 'Início'}</span>
                    <ArrowRight className="h-4 w-4 text-brand-300" aria-hidden="true" />
                    <span className="rounded-lg border border-brand-400/30 bg-brand-500/10 px-3 py-1.5 font-semibold text-white">{day(r.new_expires_at)}</span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-silver-400/10 px-4 py-2 text-xs text-silver-400">
                  <time dateTime={r.created_at}>{dt(r.created_at)}</time>
                  <span className="flex flex-wrap items-center gap-x-3">{r.total_cents > 0 && <span className="font-semibold text-silver-200">{brl(r.total_cents)}</span>}{r.order_code && <span className="font-semibold text-brand-300">Pedido {r.order_code}</span>}</span>
                </div>
              </li>))}</ul>
          )}
        </section>
      </>); }}</Async>
      <ConfirmDialog open={clearOpen} title="Limpar os logs de assinatura?" confirmLabel="Limpar logs" busyLabel="Limpando..." busy={clearAct.busy} error={clearAct.msg && !clearAct.msg.ok ? clearAct.msg.msg : ''} onCancel={() => setClearOpen(false)} onConfirm={confirmClear}>
        <p>A lista de <b className="text-white">logs de assinatura</b> do painel será esvaziada. Só novos registros aparecerão a partir de agora.</p>
        <p>Assinaturas, VIPs ativos, validades, pedidos, financeiro e o histórico de renovações que cada cliente vê no perfil <b className="text-white">não são alterados</b>. O registro da limpeza fica nos logs de auditoria.</p>
      </ConfirmDialog>
      <ConfirmDialog open={Boolean(rm)} title="Excluir esta duração do VIP?" busy={rmAct.busy} error={rmAct.msg && !rmAct.msg.ok ? rmAct.msg.msg : ''} onCancel={() => setRm(null)} onConfirm={confirmRemove}>
        <p>A duração <b className="text-white">{rm ? optName(rm) : ''}</b> ({rm?.duration_days} dias) do VIP <b className="text-white">{rm?.name}</b> deixará de aparecer na loja e não poderá mais ser comprado.</p>
        <p>Pedidos, compras e assinaturas já feitos com esta duração <b className="text-white">não são apagados</b>: o histórico financeiro e dos clientes continua intacto.</p>
      </ConfirmDialog>
    </div>
  );
}
