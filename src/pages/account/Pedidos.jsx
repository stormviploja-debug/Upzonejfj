import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { PackageCheck } from 'lucide-react';
import { Async, Badge, Btn, Card, Empty, Msg, statusTone, useAction } from '../../components/kit/Kit.jsx';
import useAsync from '../../lib/useAsync.js';
import usePublicSettings from '../../lib/publicSettings.js';
import { get, upload } from '../../lib/api.js';
import { brl, dt } from '../../lib/money.js';
import { DeliveryContent, ItemRow, StageBadge } from '../../components/shop/Entrega.jsx';
import PixBox from '../../components/shop/PixBox.jsx';

export function PedidosLista() {
  const state = useAsync(() => get('/account/purchases'), []);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">Compras</h1>
        <Link to="/conta/entregas" className="tap inline-flex items-center gap-2 rounded-md border border-brand-400/40 px-3 py-2 text-sm font-semibold text-brand-200 hover:bg-brand-500/10"><PackageCheck className="h-4 w-4" />Ver minhas entregas</Link>
      </div>
      <Async state={state}>{(d) => d.purchases.length === 0 ? <Empty>Você ainda não fez compras. <Link to="/loja/catalogo" className="text-brand-300 underline">Ver catálogo</Link></Empty> : (
        <ul className="space-y-3">{d.purchases.map((o) => (
          <li key={o.code} className="panel overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-brand-400/10 bg-ink-800/40 px-4 py-3">
              <div><p className="font-display font-bold">{o.code}{o.kind === 'vip' && ' · VIP'}</p><p className="text-xs text-silver-400">{dt(o.created_at)}</p></div>
              <div className="flex items-center gap-3"><span className="font-semibold">{brl(o.total_cents)}</span><Badge tone={statusTone(o.status)}>{o.status_label}</Badge></div>
            </div>
            <ul className="divide-y divide-silver-400/10 px-4">{o.items.map((i, n) => <ItemRow key={`${i.id ?? 'v'}-${n}`} i={i} />)}</ul>
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
              <Link to={`/conta/pedidos/${o.code}`} className="font-semibold text-brand-300 hover:underline">Ver detalhes da compra →</Link>
              {o.stage === 'entregue' && <Link to="/conta/entregas" className="font-semibold text-emerald-300 hover:underline">Ver o que recebi →</Link>}
              {o.stage === 'aguardando_pagamento' && <span className="text-xs text-amber-200">Falta enviar/confirmar o pagamento</span>}
            </div>
          </li>))}</ul>
      )}</Async>
    </div>
  );
}

export function PedidoDetalhe() {
  const { code } = useParams();
  const state = useAsync(() => get(`/shop/orders/${code}`), [code]);
  const s = usePublicSettings();
  const [file, setFile] = useState(null);
  const a = useAction();
  const send = async () => { if (!file) return a.setMsg({ ok: false, msg: 'Escolha o arquivo do comprovante.' }); const r = await a.run(() => upload(`/shop/orders/${code}/proof`, file), 'Comprovante enviado. Aguarde a análise.'); if (r) { setFile(null); state.reload(); } };
  return (
    <div className="space-y-4">
      <Link to="/conta/pedidos" className="text-sm text-silver-400 hover:text-white">← Compras</Link>
      <Async state={state}>{({ order: o }) => (<>
        <Card className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-xl font-bold">Pedido {o.code}</h1><div className="flex flex-wrap items-center gap-2"><StageBadge stage={o.stage} label={o.stage_label} /><Badge tone={statusTone(o.status)}>{o.status_label}</Badge></div></div>
          {(o.items_detail || []).length > 0 && <ul className="divide-y divide-silver-400/10">{o.items_detail.map((i, n) => <ItemRow key={`${i.id ?? 'v'}-${n}`} i={i} />)}</ul>}
          {o.game_id && <p className="rounded-md bg-ink-900 p-3 text-sm text-silver-300">ID do jogo informado: <b className="text-white">{o.game_id}</b></p>}
          <dl className="space-y-1 text-sm"><div className="flex justify-between"><dt>Subtotal</dt><dd>{brl(o.subtotal_cents)}</dd></div>{o.discount_cents > 0 && <div className="flex justify-between text-emerald-300"><dt>Desconto</dt><dd>− {brl(o.discount_cents)}</dd></div>}<div className="flex justify-between text-base font-bold text-white"><dt>Total</dt><dd>{brl(o.total_cents)}</dd></div></dl>
          {o.decision_note && <p className="rounded-md bg-ink-900 p-3 text-sm text-silver-300">Observação da equipe: {o.decision_note}</p>}
        </Card>

        {o.stage === 'entregue' && (
          <Card className="space-y-3 !border-emerald-500/40">
            <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-bold text-emerald-200">Sua entrega</h2><Link to="/conta/entregas" className="text-sm font-semibold text-brand-300 hover:underline">Todas as entregas →</Link></div>
            <DeliveryContent deliveries={o.deliveries} items={o.items_detail} note={o.delivery_note} autoNote={o.auto_note} />
          </Card>
        )}
        {['aguardando_entrega', 'em_processamento'].includes(o.stage) && (
          <Card className="space-y-1 !border-brand-400/40"><h2 className="text-lg font-bold">{o.stage === 'em_processamento' ? 'Estamos processando sua compra' : 'Pagamento confirmado: aguardando entrega'}</h2><p className="text-sm text-silver-300">Assim que a equipe entregar, o que você recebeu (link, código, arquivo ou instruções) aparece aqui e na aba <Link to="/conta/entregas" className="text-brand-300 underline">Entregas</Link>. Você também será avisado nas notificações.</p></Card>
        )}
        {o.stage === 'cancelado' && <Card className="!border-red-500/40"><h2 className="text-lg font-bold text-red-200">{o.status === 'recusado' ? 'Pagamento recusado' : 'Compra cancelada'}</h2>{o.decision_note && <p className="text-sm text-silver-300">Motivo: {o.decision_note}</p>}</Card>}
        {['aguardando_pagamento', 'aguardando_aprovacao'].includes(o.status) && (
          <Card className="space-y-3">
            <h2 className="text-lg font-bold">Pagamento</h2>
            <ol className="grid gap-2 text-xs text-silver-300 sm:grid-cols-3"><li className="rounded-md bg-ink-900 p-2.5"><b className="text-white">1. Pague</b><br />Siga as instruções abaixo.</li><li className="rounded-md bg-ink-900 p-2.5"><b className="text-white">2. Envie o comprovante</b><br />A equipe confere e aprova.</li><li className="rounded-md bg-ink-900 p-2.5"><b className="text-white">3. Receba</b><br />Veja a entrega na aba Entregas.</li></ol>
            <PixBox s={s} />
            {s.payment_instructions ? <p className="whitespace-pre-line text-sm text-silver-200">{s.payment_instructions}</p> : <p className="text-sm text-amber-200">A equipe ainda não publicou as instruções de pagamento. Abra um ticket para combinar.</p>}
            <p className="text-sm text-silver-400">Envie o comprovante (JPG, PNG, WEBP ou PDF, até 5 MB). Ele fica em armazenamento privado e só a equipe autorizada vê.</p>
            <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(e) => setFile(e.target.files?.[0] || null)} className="block w-full text-sm" aria-label="Arquivo do comprovante" />
            <Msg m={a.msg} />
            <Btn busy={a.busy} onClick={send}>Enviar comprovante</Btn>
            {o.proofs.length > 0 && <p className="text-xs text-silver-400">{o.proofs.length} comprovante(s) enviado(s).</p>}
          </Card>
        )}

        <Card>
          <h2 className="mb-3 text-lg font-bold">Andamento</h2>
          <ol className="space-y-2 border-l border-brand-400/30 pl-4 text-sm">{o.events.map((e, i) => <li key={i}><p className="font-semibold text-silver-100">{e.status_label}</p><p className="text-xs text-silver-400">{dt(e.created_at)}{e.note ? ` — ${e.note}` : ''}</p></li>)}</ol>
        </Card>
      </>)}</Async>
    </div>
  );
}
