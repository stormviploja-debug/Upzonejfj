import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Async, Badge, Btn, Card, Label, Msg, inputCls, useAction } from '../../components/kit/Kit.jsx';
import { H1 } from '../../components/kit/Admin.jsx';
import useAsync from '../../lib/useAsync.js';
import { get, put } from '../../lib/api.js';
import { refreshPublicSettings } from '../../lib/publicSettings.js';
import SalesChannelCard from '../../components/admin/SalesChannelCard.jsx';

const FIELDS = [
  ['store_name', 'Nome da loja', 'text'], ['logo_url', 'Logo (link https)', 'text'], ['primary_color', 'Cor principal (#RRGGBB)', 'color'],
  ['description', 'Descrição', 'text'], ['business_info', 'Informações comerciais', 'area'], ['contact_email', 'E-mail de contato', 'text'], ['contact_whatsapp', 'WhatsApp / telefone', 'text'], ['discord_invite', 'Convite do Discord', 'text'],
  ['payment_instructions', 'Instruções de pagamento (exibidas ao cliente no pedido)', 'area'], ['rules', 'Regras da loja', 'area'], ['terms', 'Termos de uso', 'area'], ['privacy', 'Política de privacidade', 'area'],
  ['promo_title', 'Banner da loja: título', 'text'], ['promo_text', 'Banner da loja: texto', 'text'], ['promo_coupon', 'Banner da loja: cupom em destaque (código)', 'text'],
  ['email_sender_name', 'Nome do remetente dos e-mails', 'text'], ['notifications_enabled', 'Notificações (sim/não)', 'text'],
];
const INTEG = [['d1', 'Banco D1'], ['r2', 'Armazenamento R2 (comprovantes)'], ['owner_login', 'Login do proprietário'], ['discord_oauth', 'Discord OAuth2'], ['discord_bot', 'Bot do Discord'], ['google_oauth', 'Google OAuth'], ['email_brevo', 'E-mail (Brevo)']];

export default function ConfigAdmin() {
  const state = useAsync(() => get('/admin/settings'), []);
  const integ = useAsync(() => get('/admin/integrations'), []);
  const [v, setV] = useState({});
  const a = useAction();
  useEffect(() => { if (state.data) setV(state.data.settings); }, [state.data]);
  const save = async (e) => { e.preventDefault(); const r = await a.run(() => put('/admin/settings', v), 'Configurações salvas.'); if (r) refreshPublicSettings(); };
  return (
    <div className="space-y-6">
      <H1>Configurações</H1>
      <Card>
        <h2 className="mb-3 text-lg font-bold">Integrações (somente leitura)</h2>
        <Async state={integ}>{(d) => (<ul className="grid gap-2 sm:grid-cols-2">{INTEG.map(([k, l]) => <li key={k} className="flex items-center justify-between rounded-md bg-ink-900 px-3 py-2 text-sm">{l}<Badge tone={d[k] ? 'green' : 'amber'}>{d[k] ? 'configurado' : 'faltam credenciais'}</Badge></li>)}</ul>)}</Async>
        <p className="mt-3 text-xs text-silver-400">“Configurado” indica apenas que as variáveis existem no servidor; não prova que o provedor aceitou a chave. Segredos nunca aparecem aqui: são definidos em Cloudflare → Settings → Variables and Secrets.</p>
      </Card>
      <SalesChannelCard />
      <Card className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="text-lg font-bold">Planos VIP e durações</h2><p className="text-sm text-silver-300">Cadastre, edite e remova durações (10, 20, 30, 60 dias ou qualquer outra), com nome, preço, descrição e imagem.</p></div>
        <Link to="/admin/vip" className="tap inline-flex items-center rounded-md bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white shadow-neon hover:bg-brand-500">Gerenciar planos VIP</Link>
      </Card>
      <Async state={state}>{() => (
        <form onSubmit={save} className="space-y-4">
          <Card className="grid gap-3 md:grid-cols-2">{FIELDS.map(([k, label, type]) => (
            <div key={k} className={type === 'area' ? 'md:col-span-2' : ''}><Label text={label}>{type === 'area'
              ? <textarea className={inputCls} rows={5} value={v[k] || ''} onChange={(e) => setV({ ...v, [k]: e.target.value })} />
              : <input type={type === 'color' ? 'color' : 'text'} className={type === 'color' ? 'h-10 w-full rounded-md bg-ink-900' : inputCls} value={v[k] || (type === 'color' ? '#2563eb' : '')} onChange={(e) => setV({ ...v, [k]: e.target.value })} />}</Label></div>))}</Card>
          <Msg m={a.msg} /><Btn type="submit" busy={a.busy}>Salvar configurações</Btn>
        </form>)}</Async>
    </div>
  );
}
