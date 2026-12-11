import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowRight, Check, Crown, History, Lock, ShieldOff, Ticket } from 'lucide-react';
import { Async, Badge, Btn, Card, Label, Msg, inputCls, statusTone, useAction } from '../../components/kit/Kit.jsx';
import UserAvatar from '../../components/ui/UserAvatar.jsx';
import { useCustomer } from '../../context/CustomerContext.jsx';
import useAsync from '../../lib/useAsync.js';
import { del, get, put, upload } from '../../lib/api.js';
import { AVATAR_TYPES, prepareAvatar } from '../../lib/image.js';
import { brl, day, dt } from '../../lib/money.js';

const linkCls = 'tap inline-flex items-center justify-center rounded-md border border-silver-400/30 px-4 py-2.5 text-sm font-semibold text-silver-100 transition hover:border-brand-400 hover:bg-brand-500/10';

// Uma linha do bloco "Acesso e segurança": nome do método, estado e (se não estiver conectado) o botão de conectar.
function Conexao({ nome, ligada, detalhe, href, disponivel, children }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand-400/15 bg-ink-800/50 p-4">
      <div className="flex min-w-0 items-center gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-brand-500/15 text-brand-300">{children}</span>
        <div className="min-w-0">
          <p className="font-semibold text-silver-100">Login com {nome}</p>
          <p className="truncate text-sm text-silver-400">{ligada ? `Conta vinculada${detalhe ? ` · ${detalhe}` : ''}` : 'Conta não conectada'}</p>
        </div>
      </div>
      {ligada ? <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-300"><Check className="h-4 w-4" aria-hidden="true" />Conectada</span>
        : disponivel ? <a href={href} className={linkCls}>Conectar {nome}</a>
          : <span className="text-xs text-silver-400">Indisponível no momento</span>}
    </div>
  );
}

const FILTROS = [
  { k: 'todos', label: 'Todos', ok: () => true },
  { k: 'aguardando', label: 'Aguardando', ok: (o) => o.stage === 'aguardando_pagamento' },
  { k: 'pagos', label: 'Pagos', ok: (o) => !['aguardando_pagamento', 'entregue', 'cancelado', 'recusado'].includes(o.stage) },
  { k: 'entregues', label: 'Entregues', ok: (o) => o.stage === 'entregue' },
];

export default function Perfil() {
  const { user, refresh, remember, updateRemember } = useCustomer();
  const keep = useAction();
  const [name, setName] = useState(user?.name || '');
  const save = useAction();
  const photo = useAction();
  const pick = useRef(null);
  const [preview, setPreview] = useState(null); // mostra a foto escolhida enquanto envia
  const [prov, setProv] = useState({});
  const [filtro, setFiltro] = useState('todos');
  const compras = useAsync(() => get('/account/purchases'), []);
  const visao = useAsync(() => get('/account/overview'), []);
  // "Meus benefícios" no menu do topo leva a /conta#beneficios: rola até o bloco depois que ele carregou.
  const loc = useLocation();
  useEffect(() => {
    if (loc.hash !== '#beneficios' || visao.loading) return undefined;
    const tm = setTimeout(() => document.getElementById('beneficios')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
    return () => clearTimeout(tm);
  }, [loc.hash, loc.key, visao.loading]);
  useEffect(() => { get('/auth/providers').then(setProv).catch(() => {}); }, []);
  useEffect(() => { setName(user?.name || ''); }, [user?.name]);

  const changePhoto = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPreview(url);
    const r = await photo.run(async () => upload('/account/avatar', await prepareAvatar(file)), 'Foto atualizada.');
    if (r) await refresh();
    setPreview(null);
    URL.revokeObjectURL(url);
  };
  const removePhoto = async () => {
    const r = await photo.run(() => del('/account/avatar'), 'Foto removida.');
    if (r) await refresh();
  };
  const fonte = /\/avatars\/\d+\/(up|gg|dc)-/.exec(user?.avatar_url || '')?.[1];
  const fonteTxt = { up: 'Foto enviada por você', gg: 'Foto importada do Google', dc: 'Foto importada do Discord' }[fonte];
  const mudou = name.trim() !== (user?.name || '');

  return (
    <div className="space-y-5">
      <Card className="space-y-4">
        <div>
          <h1 className="text-xl font-bold">Dados da conta</h1>
          <p className="text-sm text-silver-400">Seu nome e sua foto aparecem no atendimento.</p>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <Badge>ID #{user?.id}</Badge>
            <Badge tone={user?.email_verified ? 'green' : 'amber'}>{user?.email_verified ? 'E-mail verificado' : 'E-mail não verificado'}</Badge>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <div className="relative">
            <UserAvatar src={preview || user?.avatar_url} size={96} alt={`Foto de ${user?.name || 'perfil'}`} />
            {photo.busy && <span className="absolute inset-0 grid place-items-center rounded-full bg-ink-950/60 text-xs font-semibold text-white" role="status">Enviando…</span>}
          </div>
          <div className="min-w-0 space-y-2">
            <input ref={pick} type="file" accept={AVATAR_TYPES.join(',')} onChange={changePhoto} className="sr-only" aria-label="Escolher foto de perfil" data-testid="avatar-input" />
            <div className="flex flex-wrap gap-2">
              <Btn variant="ghost" busy={photo.busy} onClick={() => pick.current?.click()}>{user?.avatar_url ? 'Trocar foto' : 'Enviar foto'}</Btn>
              {user?.avatar_url && <Btn variant="danger" disabled={photo.busy} onClick={removePhoto}>Remover foto</Btn>}
            </div>
            {fonteTxt && <p className="text-xs text-silver-400">{fonteTxt}</p>}
            <Msg m={photo.msg} />
          </div>
        </div>
        <Label text="Nome de usuário"><input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="nickname" /></Label>
        <Label text="E-mail">
          <div className="relative">
            <input className={`${inputCls} cursor-not-allowed pr-10 opacity-70`} value={user?.email || 'Sem e-mail cadastrado'} readOnly disabled aria-describedby="email-ajuda" />
            <Lock className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-silver-400" aria-hidden="true" />
          </div>
          <span id="email-ajuda" className="mt-1.5 block text-xs text-silver-400">O e-mail só pode ser alterado pela administração. Fale com o suporte se precisar trocar.</span>
        </Label>
        <Msg m={save.msg} />
        <div className="flex justify-end">
          <Btn busy={save.busy} disabled={!mudou} onClick={async () => { const r = await save.run(() => put('/account/profile', { name }), 'Alterações salvas.'); if (r) refresh(); }}>Salvar alterações</Btn>
        </div>
      </Card>

      <Card className="space-y-3">
        <div>
          <h2 className="text-lg font-bold">Acesso e segurança</h2>
          <p className="text-sm text-silver-400">Como você entra na sua conta.</p>
        </div>
        <Conexao nome="Google" ligada={user?.google_linked} href="/api/auth/google/start" disponivel={prov.google}>
          <span className="font-display text-lg font-bold" aria-hidden="true">G</span>
        </Conexao>
        <Conexao nome="Discord" ligada={user?.discord_linked} detalhe={user?.discord_username} href="/api/auth/discord/start" disponivel={prov.discord}>
          <span className="font-display text-lg font-bold" aria-hidden="true">D</span>
        </Conexao>
        <div className="border-t border-silver-400/10 pt-3">
          <label className="flex cursor-pointer items-start gap-3 text-sm">
            <input type="checkbox" className="mt-0.5 h-4 w-4 accent-brand-500" checked={remember} disabled={keep.busy}
              onChange={(e) => keep.run(() => updateRemember(e.target.checked), e.target.checked ? 'Você continuará conectado neste dispositivo.' : 'Você será desconectado ao fechar o navegador.')} />
            <span><span className="font-semibold text-silver-200">Manter conectado neste dispositivo</span><br /><span className="text-xs text-silver-400">Use apenas em aparelhos seus. Desmarque em computadores compartilhados.</span></span>
          </label>
          <div className="mt-2"><Msg m={keep.msg} /></div>
        </div>
      </Card>

      <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold">Meus pedidos</h2>
          <Link to="/conta/pedidos" className={linkCls}>Histórico completo →</Link>
        </div>
        <Async state={compras}>{(d) => {
          const lista = d.purchases || [];
          const f = FILTROS.find((x) => x.k === filtro) || FILTROS[0];
          const vistos = lista.filter(f.ok);
          return (<>
            <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filtrar pedidos">
              {FILTROS.map((x) => (
                <button key={x.k} type="button" role="tab" aria-selected={filtro === x.k} onClick={() => setFiltro(x.k)}
                  className={`chip ${filtro === x.k ? '!border-brand-400 !bg-brand-500/20 !text-white' : ''}`}>{x.label} · {lista.filter(x.ok).length}</button>
              ))}
            </div>
            {vistos.length === 0 ? (
              <div className="py-4 text-center text-sm text-silver-300">
                <p>Nenhum pedido nessa categoria.</p>
                <Link to="/loja/catalogo" className={`${linkCls} mt-3`}>Ver produtos</Link>
              </div>
            ) : (
              <ul className="space-y-2">{vistos.slice(0, 5).map((o) => (
                <li key={o.code}>
                  <Link to={`/conta/pedidos/${o.code}`} className="tap flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand-400/15 bg-ink-800/50 px-4 py-3 text-sm transition hover:border-brand-400/50">
                    <span><span className="font-display font-bold">{o.code}{o.kind === 'vip' && ' · VIP'}</span><span className="block text-xs text-silver-400">{dt(o.created_at)}</span></span>
                    <span className="flex items-center gap-3"><span className="font-semibold">{brl(o.total_cents)}</span><Badge tone={statusTone(o.status)}>{o.status_label}</Badge></span>
                  </Link>
                </li>))}</ul>
            )}
          </>);
        }}</Async>
      </Card>

      <div id="beneficios" className="scroll-mt-24">
      <Card className="space-y-4">
        <div className="flex items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-brand-500/15 text-brand-300"><Crown className="h-5 w-5" aria-hidden="true" /></span>
          <div>
            <h2 className="text-lg font-bold">Meus benefícios</h2>
            <p className="text-sm text-silver-400">Confira seus acessos, status e validade.</p>
          </div>
        </div>
        <Async state={visao}>{(d) => (!d.vip && d.coupons.length === 0 && d.purchased.length === 0 && d.renewals.length === 0 ? (
          <div className="rounded-xl border border-dashed border-brand-400/25 p-6 text-center">
            <p className="font-semibold">Seus benefícios aparecerão aqui</p>
            <p className="mt-1 text-sm text-silver-400">Quando houver um benefício associado à sua conta, você poderá acompanhar a validade nesta área.</p>
          </div>
        ) : (<>
          {d.vip && (
            <div className="rounded-xl border border-brand-400/15 bg-ink-800/50 p-4">
              <p className="flex items-center gap-2 font-semibold"><Crown className="h-4 w-4 text-brand-300" aria-hidden="true" />VIP {d.vip.plan} <Badge tone={d.vip.active ? 'green' : 'red'}>{d.vip.active ? 'Ativo' : d.vip.status === 'cancelled' ? 'Cancelado' : 'Vencido'}</Badge></p>
              <p className="mt-1 text-sm text-silver-300">{day(d.vip.starts_at)} até {day(d.vip.expires_at)}</p>
            </div>
          )}
          {!d.vip?.active && (
            <div role="status" className="rounded-xl border border-red-400/30 bg-gradient-to-br from-red-950/50 to-ink-800/40 p-4">
              <p className="flex items-center gap-2 font-display font-bold text-red-200"><ShieldOff className="h-5 w-5 shrink-0" aria-hidden="true" />Você não possui nenhum VIP ativo</p>
              <p className="mt-1 text-sm text-silver-300">
                {!d.vip ? 'Você ainda não tem um plano VIP na sua conta.'
                  : d.vip.status === 'cancelled' ? `Seu VIP ${d.vip.plan} foi cancelado e seus benefícios VIP não estão mais disponíveis.`
                    : `Seu VIP ${d.vip.plan} venceu em ${day(d.vip.expires_at)} e seus benefícios VIP não estão mais disponíveis.`}
              </p>
              <Link to="/vip" className={`${linkCls} mt-3`}>Ver planos VIP</Link>
            </div>
          )}
          {(d.renewals.length > 0 || d.vip) && (
            <div>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-silver-200">Histórico de renovações</h3>
                <Link to="/conta/vip/historico" className="tap inline-flex items-center gap-1.5 rounded-full border border-brand-400/40 bg-brand-500/10 px-3.5 py-1.5 text-xs font-bold text-brand-200 transition hover:border-brand-300 hover:bg-brand-500/20"><History className="h-3.5 w-3.5" aria-hidden="true" />Ver histórico completo<ArrowRight className="h-3.5 w-3.5" aria-hidden="true" /></Link>
              </div>
              {d.renewals.length > 0
                ? <ul className="space-y-1 text-sm text-silver-300">{d.renewals.slice(0, 5).map((r, i) => <li key={i}>{day(r.created_at)} — +{r.days_added} dias, válido até {day(r.new_expires_at)}</li>)}{d.renewals.length > 5 && <li className="text-xs text-silver-400">+ {d.renewals.length - 5} renovação(ões) no histórico completo</li>}</ul>
                : <p className="text-sm text-silver-400">Nenhuma renovação registrada ainda.</p>}
            </div>
          )}
          {d.purchased.length > 0 && (
            <div>
              <h3 className="mb-2 text-sm font-semibold text-silver-200">Produtos adquiridos</h3>
              <ul className="list-disc space-y-1 pl-5 text-sm">{d.purchased.map((p) => <li key={p.product_id}>{p.name}</li>)}</ul>
            </div>
          )}
          {d.coupons.length > 0 && (
            <div>
              <h3 className="mb-2 text-sm font-semibold text-silver-200">Cupons disponíveis</h3>
            <ul className="grid gap-2 sm:grid-cols-2">{d.coupons.map((c) => (
              <li key={c.code} className="rounded-xl border border-brand-400/15 bg-ink-800/50 p-4 text-sm">
                <p className="flex items-center gap-2 font-display font-bold text-brand-300"><Ticket className="h-4 w-4" aria-hidden="true" />{c.code}</p>
                <p className="mt-1">{c.kind === 'percent' ? `${c.value}% de desconto` : `${brl(c.value)} de desconto`}{c.min_order_cents > 0 && ` (compras a partir de ${brl(c.min_order_cents)})`}</p>
                {c.ends_at && <p className="text-xs text-silver-400">Válido até {day(c.ends_at)}</p>}
              </li>))}</ul>
            </div>
          )}
        </>))}</Async>
      </Card>
      </div>
    </div>
  );
}
