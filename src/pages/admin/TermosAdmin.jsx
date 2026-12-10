import { useEffect, useState } from 'react';
import { Async, Btn, Card, Label, Msg, inputCls, useAction } from '../../components/kit/Kit.jsx';
import { H1 } from '../../components/kit/Admin.jsx';
import useAsync from '../../lib/useAsync.js';
import { get, put } from '../../lib/api.js';
import { refreshPublicSettings } from '../../lib/publicSettings.js';

// Os três textos ficam no D1 (app_settings) e aparecem em /termos no site público.
const DOCS = [
  ['terms_purchase', 'Termos de Compra'],
  ['terms_refund', 'Política de Reembolso'],
  ['terms', 'Termos de Uso'],
];

export default function TermosAdmin() {
  const state = useAsync(() => get('/admin/settings'), []);
  const [v, setV] = useState({});
  const a = useAction();
  useEffect(() => { if (state.data) setV(Object.fromEntries(DOCS.map(([k]) => [k, state.data.settings[k] || '']))); }, [state.data]);
  const save = async (e) => {
    e.preventDefault();
    const r = await a.run(() => put('/admin/settings', v), 'Termos salvos. Já aparecem no site.');
    if (r) refreshPublicSettings();
  };
  return (
    <div className="space-y-6">
      <H1>Termos</H1>
      <Async state={state}>{() => (
        <form onSubmit={save} className="space-y-4">
          <p className="text-sm text-silver-300">Edite os textos exibidos em “Termos” no rodapé do site. Quebras de linha são mantidas.</p>
          {DOCS.map(([k, label]) => (
            <Card key={k}>
              <Label text={label}>
                <textarea className={inputCls} rows={10} maxLength={20000} value={v[k] || ''} onChange={(e) => setV({ ...v, [k]: e.target.value })} />
              </Label>
              <p className="mt-1 text-xs text-silver-400">{(v[k] || '').length}/20000 caracteres</p>
            </Card>
          ))}
          <Msg m={a.msg} />
          <Btn type="submit" busy={a.busy}>Salvar termos</Btn>
        </form>
      )}</Async>
    </div>
  );
}
