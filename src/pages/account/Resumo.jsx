import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Async, Badge, Btn, Card, Label, Msg, inputCls, useAction } from '../../components/kit/Kit.jsx';
import UserAvatar from '../../components/ui/UserAvatar.jsx';
import { useCustomer } from '../../context/CustomerContext.jsx';
import useAsync from '../../lib/useAsync.js';
import { get, put, upload } from '../../lib/api.js';
import { AVATAR_TYPES, prepareAvatar } from '../../lib/image.js';
import { brl, day } from '../../lib/money.js';

export default function Resumo() {
  const { user, refresh, remember, updateRemember } = useCustomer();
  const state = useAsync(() => get('/account/overview'), []);
  const [name, setName] = useState(user?.name || '');
  const a = useAction();
  const keep = useAction();
  const photo = useAction();
  const pick = useRef(null);
  const [preview, setPreview] = useState(null); // mostra a foto escolhida enquanto envia
  // Escolheu uma imagem da galeria/arquivos: reduz no navegador, envia e atualiza o perfil.
  const changePhoto = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // permite escolher o mesmo arquivo de novo
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPreview(url);
    const r = await photo.run(async () => upload('/account/avatar', await prepareAvatar(file)), 'Foto atualizada.');
    if (r) await refresh();
    setPreview(null);
    URL.revokeObjectURL(url);
  };
  const fonte = /\/avatars\/\d+\/(up|gg|dc)-/.exec(user?.avatar_url || '')?.[1];
  const fonteTxt = { up: 'Foto enviada por você', gg: 'Foto importada do Google', dc: 'Foto importada do Discord' }[fonte];
  const [prov, setProv] = useState({});
  useEffect(() => { get('/auth/providers').then(setProv).catch(() => {}); }, []);
  return (
    <div className="space-y-5">
      <Card className="flex flex-wrap items-center gap-4">
        <div className="relative">
          <UserAvatar src={preview || user?.avatar_url} size={96} alt={`Foto de ${user?.name || 'perfil'}`} />
          {photo.busy && <span className="absolute inset-0 grid place-items-center rounded-full bg-ink-950/60 text-xs font-semibold text-white" role="status">Enviando…</span>}
        </div>
        <div className="min-w-0">
          <h1 className="truncate text-xl font-bold">{user?.name}</h1>
          <p className="truncate text-sm text-silver-400">{user?.email || 'Sem e-mail cadastrado'} · ID #{user?.id}</p>
          <div className="mt-1 flex flex-wrap gap-1.5">
            <Badge tone={user?.email_verified ? 'green' : 'amber'}>{user?.email_verified ? 'E-mail verificado' : 'E-mail não verificado'}</Badge>
            {user?.discord_linked ? <Badge>Discord: {user.discord_username}</Badge> : null}
            {user?.google_linked ? <Badge>Google vinculado</Badge> : null}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1">
            <input ref={pick} type="file" accept={AVATAR_TYPES.join(',')} onChange={changePhoto} className="sr-only" aria-label="Escolher foto de perfil" data-testid="avatar-input" />
            <Btn variant="ghost" busy={photo.busy} onClick={() => pick.current?.click()}>{user?.avatar_url ? 'Trocar foto' : 'Enviar foto'}</Btn>
            {fonteTxt && <span className="text-xs text-silver-400">{fonteTxt}</span>}
          </div>
          <div className="mt-2"><Msg m={photo.msg} /></div>
        </div>
      </Card>

      <Async state={state}>{(d) => (<>
        <Card>
          <h2 className="mb-3 text-lg font-bold">VIP</h2>
          {!d.vip ? <p className="text-sm text-silver-300">Você ainda não tem VIP. <Link to="/vip" className="text-brand-300 underline">Ver planos</Link></p> : (
            <dl className="grid gap-2 text-sm sm:grid-cols-4">
              <div><dt className="text-silver-400">Plano</dt><dd className="font-semibold">{d.vip.plan}</dd></div>
              <div><dt className="text-silver-400">Situação</dt><dd><Badge tone={d.vip.active ? 'green' : 'red'}>{d.vip.active ? 'Ativo' : d.vip.status === 'cancelled' ? 'Cancelado' : 'Vencido'}</Badge></dd></div>
              <div><dt className="text-silver-400">Início</dt><dd>{day(d.vip.starts_at)}</dd></div>
              <div><dt className="text-silver-400">Vencimento</dt><dd>{day(d.vip.expires_at)}</dd></div>
            </dl>
          )}
          {d.renewals.length > 0 && (<div className="mt-4"><h3 className="mb-2 text-sm font-semibold text-silver-200">Histórico de renovações</h3>
            <ul className="space-y-1 text-sm text-silver-300">{d.renewals.map((r, i) => <li key={i}>{day(r.created_at)} — +{r.days_added} dias, válido até {day(r.new_expires_at)}</li>)}</ul></div>)}
        </Card>
        <Card>
          <h2 className="mb-3 text-lg font-bold">Produtos adquiridos</h2>
          {d.purchased.length === 0 ? <p className="text-sm text-silver-300">Nenhum produto com pagamento aprovado ainda.</p> : <ul className="list-disc space-y-1 pl-5 text-sm">{d.purchased.map((p) => <li key={p.product_id}>{p.name}</li>)}</ul>}
        </Card>
        <Card>
          <h2 className="mb-3 text-lg font-bold">Cupons disponíveis</h2>
          {d.coupons.length === 0 ? <p className="text-sm text-silver-300">Nenhum cupom disponível agora.</p> : (
            <ul className="grid gap-2 sm:grid-cols-2">{d.coupons.map((c) => <li key={c.code} className="rounded-md border border-brand-400/30 p-3 text-sm"><p className="font-display font-bold text-brand-300">{c.code}</p><p>{c.kind === 'percent' ? `${c.value}% de desconto` : `${brl(c.value)} de desconto`}{c.min_order_cents > 0 && ` (compras a partir de ${brl(c.min_order_cents)})`}</p>{c.ends_at && <p className="text-xs text-silver-400">Válido até {day(c.ends_at)}</p>}</li>)}</ul>
          )}
        </Card>
      </>)}</Async>

      <Card className="space-y-3">
        <h2 className="text-lg font-bold">Configurações da conta</h2>
        <Label text="Nome"><input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} /></Label>
        <Msg m={a.msg} />
        <div className="flex flex-wrap gap-2">
          <Btn busy={a.busy} onClick={async () => { await a.run(() => put('/account/profile', { name }), 'Nome atualizado.'); refresh(); }}>Salvar</Btn>
          {prov.discord && !user?.discord_linked && <a href="/api/auth/discord/start" className="tap inline-flex items-center rounded-md border border-silver-400/30 px-4 text-sm">Vincular Discord</a>}
          {prov.google && !user?.google_linked && <a href="/api/auth/google/start" className="tap inline-flex items-center rounded-md border border-silver-400/30 px-4 text-sm">Vincular Google</a>}
        </div>
        <div className="border-t border-silver-400/10 pt-3">
          <label className="flex cursor-pointer items-start gap-3 text-sm">
            <input type="checkbox" className="mt-0.5 h-4 w-4 accent-brand-500" checked={remember} disabled={keep.busy}
              onChange={(e) => keep.run(() => updateRemember(e.target.checked), e.target.checked ? 'Você continuará conectado neste dispositivo.' : 'Você será desconectado ao fechar o navegador.')} />
            <span><span className="font-semibold text-silver-200">Manter conectado neste dispositivo</span><br /><span className="text-xs text-silver-400">Use apenas em aparelhos seus. Desmarque em computadores compartilhados.</span></span>
          </label>
          <div className="mt-2"><Msg m={keep.msg} /></div>
        </div>
      </Card>
    </div>
  );
}
