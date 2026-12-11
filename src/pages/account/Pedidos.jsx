import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowRight, Check, CreditCard, FileCheck2, Package, PackageCheck, UploadCloud } from 'lucide-react';
import PageHeader from '../../components/account/PageHeader.jsx';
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
    <div className="space-y-5">
      <PageHeader icon={Package} title="Compras" subtitle="Todos os seus pedidos, com o andamento de cada item.">
        <Link to="/conta/entregas" className="tap inline-flex w-full items-center justify-center gap-2 rounded-xl border border-brand-400/40 bg-brand-500/10 px-4 text-sm font-semibold text-brand-200 transition hover:border-brand-300 hover:bg-brand-500/20 sm:w-auto"><PackageCheck className="h-4 w-4" aria-hidden="true" />Ver minhas entregas</Link>
      </PageHeader>
      <Async state={state}>{(d) => d.purchases.length === 0 ? <Empty>Você ainda não fez compras. <Link to="/loja/catalogo" className="text-brand-300 underline">Ver catálogo</Link></Empty> : (
        <ul className="space-y-4">{d.purchases.map((o) => (
          <li key={o.code} className="panel overflow-hidden !border-brand-400/25 transition duration-300 hover:!border-brand-400/50">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-brand-400/15 bg-gradient-to-r from-brand-900/50 via-ink-800/60 to-ink-800/40 px-4 py-3.5">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 font-display text-lg font-extrabold leading-tight text-white">{o.code}{o.kind === 'vip' && <span className="rounded-full border border-amber-300/40 bg-amber-300/10 px-2 py-0.5 font-sans text-[11px] font-bold uppercase tracking-wider text-amber-200">VIP</span>}</p>
                <p className="text-xs text-silver-400">{dt(o.created_at)}</p>
              </div>
              <div className="flex items-center gap-3"><span className="font-display text-xl font-extrabold text-white">{brl(o.total_cents)}</span><Badge tone={statusTone(o.status)}>{o.status_label}</Badge></div>
            </div>
            <ul className="divide-y divide-silver-400/10 px-4">{o.items.map((i, n) => <ItemRow key={`${i.id ?? 'v'}-${n}`} i={i} />)}</ul>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-silver-400/10 bg-ink-900/40 px-4 py-3 text-sm">
              <Link to={`/conta/pedidos/${o.code}`} className="tap inline-flex items-center gap-1.5 font-semibold text-brand-300 transition hover:text-white">Ver detalhes da compra<ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>
              {o.stage === 'entregue' && <Link to="/conta/entregas" className="tap inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-500/10 px-3.5 text-xs font-bold text-emerald-200 transition hover:bg-emerald-500/20">Ver o que recebi<ArrowRight className="h-3.5 w-3.5" aria-hidden="true" /></Link>}
              {o.stage === 'aguardando_pagamento' && <span className="rounded-full border border-amber-300/30 bg-amber-300/10 px-3 py-1 text-xs font-semibold text-amber-200">Falta enviar/confirmar o pagamento</span>}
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
        <section className="pay-ticket" aria-label={`Pedido ${o.code}`}>
          <header className="pay-ticket-head">
            <div className="min-w-0">
              <p className="font-display text-xs font-semibold tracking-wide text-brand-300">PEDIDO{o.created_at ? ` · ${dt(o.created_at)}` : ''}</p>
              <h1 className="font-display text-xl font-extrabold text-white sm:text-2xl">{o.code}</h1>
            </div>
            <div className="flex flex-wrap items-center gap-2"><StageBadge stage={o.stage} label={o.stage_label} /><Badge tone={statusTone(o.status)}>{o.status_label}</Badge></div>
          </header>
          <div className="space-y-3 p-4 sm:p-5">
            {(o.items_detail || []).length > 0 && <ul className="divide-y divide-silver-400/10">{o.items_detail.map((i, n) => <ItemRow key={`${i.id ?? 'v'}-${n}`} i={i} />)}</ul>}
            {o.game_id && <p className="rounded-xl border border-brand-400/20 bg-ink-900/60 p-3 text-sm text-silver-300">ID do jogo informado: <b className="text-white">{o.game_id}</b></p>}
          </div>
          <div className="pay-perf" />
          <div className="space-y-3 p-4 sm:p-5">
            <dl className="space-y-1.5 text-sm text-silver-300"><div className="flex justify-between"><dt>Subtotal</dt><dd>{brl(o.subtotal_cents)}</dd></div>{o.discount_cents > 0 && <div className="flex justify-between text-emerald-300"><dt>Desconto</dt><dd>− {brl(o.discount_cents)}</dd></div>}<div className="flex items-baseline justify-between border-t border-silver-400/10 pt-2 text-white"><dt className="font-semibold">Total</dt><dd className="font-display text-2xl font-extrabold">{brl(o.total_cents)}</dd></div></dl>
            {o.decision_note && <p className="rounded-xl bg-ink-900/60 p-3 text-sm text-silver-300">Observação da equipe: {o.decision_note}</p>}
          </div>
        </section>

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
          <section className="pay-ticket" aria-labelledby="pagamento-titulo">
            <header className="pay-ticket-head">
              <div className="flex items-center gap-3">
                <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-500/15 text-brand-300"><CreditCard className="h-5 w-5" aria-hidden="true" /></span>
                <div><p className="font-display text-xs font-semibold tracking-wide text-brand-300">PASSO A PASSO</p><h2 id="pagamento-titulo" className="font-display text-lg font-bold text-white">Pagamento</h2></div>
              </div>
              <div className="text-right"><p className="text-[11px] font-semibold uppercase tracking-wide text-silver-400">Valor a pagar</p><p className="font-display text-xl font-extrabold text-white">{brl(o.total_cents)}</p></div>
            </header>
            <div className="space-y-4 p-4 sm:p-5">
              <ol className="grid gap-2 sm:grid-cols-3">{[['Pague', 'Siga as instruções abaixo.'], ['Envie o comprovante', 'A equipe confere e aprova.'], ['Receba', 'Veja a entrega na aba Entregas.']].map(([t, d], i) => {
                const done = i < (o.proofs.length > 0 ? 1 : 0);
                return (<li key={t} className="flex items-start gap-3 rounded-xl border border-brand-400/15 bg-ink-900/60 p-3">
                  <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full font-display text-sm font-bold text-white ${done ? 'bg-emerald-500' : 'bg-gradient-to-br from-brand-600 to-brand-400'}`}>{done ? <Check className="h-4 w-4" aria-hidden="true" /> : i + 1}</span>
                  <span className="text-xs text-silver-300"><b className="block text-sm text-white">{t}</b>{d}</span>
                </li>);
              })}</ol>
              <PixBox s={s} />
              {s.payment_instructions ? <div className="rounded-xl border border-silver-400/15 bg-ink-900/60 p-4"><p className="mb-1 text-[11px] font-semibold uppercase tracking-widest text-brand-300">Instruções de pagamento</p><p className="whitespace-pre-line text-sm text-silver-200">{s.payment_instructions}</p></div> : <p className="rounded-xl border border-amber-400/30 bg-amber-400/5 p-4 text-sm text-amber-200">A equipe ainda não publicou as instruções de pagamento. Abra um ticket para combinar.</p>}
            </div>
            <div className="pay-perf" />
            <div className="space-y-3 p-4 sm:p-5">
              <div><h3 className="font-display text-base font-bold text-white">Enviar comprovante</h3><p className="text-sm text-silver-400">JPG, PNG, WEBP ou PDF, até 5 MB. Ele fica em armazenamento privado e só a equipe autorizada vê.</p></div>
              <label className="pay-drop" data-has-file={Boolean(file)}>
                <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(e) => setFile(e.target.files?.[0] || null)} className="sr-only" aria-label="Arquivo do comprovante" />
                {file ? <FileCheck2 className="h-7 w-7 text-emerald-300" aria-hidden="true" /> : <UploadCloud className="h-7 w-7 text-brand-300" aria-hidden="true" />}
                <span className="max-w-full break-all text-sm font-semibold text-white">{file ? file.name : 'Toque para escolher o comprovante'}</span>
                <span className="text-xs text-silver-400">{file ? 'Toque para trocar o arquivo' : 'Foto, captura de tela ou PDF do pagamento'}</span>
              </label>
              <Msg m={a.msg} />
              <button type="button" disabled={a.busy} onClick={send} className="btn-buy py-3 text-base"><UploadCloud className="h-4 w-4" aria-hidden="true" />{a.busy ? 'Enviando...' : 'Enviar comprovante'}</button>
              {o.proofs.length > 0 && <p className="flex items-center gap-1.5 text-xs text-emerald-300"><Check className="h-3.5 w-3.5" aria-hidden="true" />{o.proofs.length} comprovante(s) enviado(s).</p>}
            </div>
          </section>
        )}

        <Card>
          <h2 className="mb-3 text-lg font-bold">Andamento</h2>
          <ol className="space-y-3 border-l border-brand-400/30 pl-5 text-sm">{o.events.map((e, i) => <li key={i} className="relative"><span aria-hidden="true" className="absolute -left-[1.62rem] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-brand-300 bg-ink-950" /><p className="font-semibold text-silver-100">{e.status_label}</p><p className="text-xs text-silver-400">{dt(e.created_at)}{e.note ? ` — ${e.note}` : ''}</p></li>)}</ol>
        </Card>
      </>)}</Async>
    </div>
  );
}
