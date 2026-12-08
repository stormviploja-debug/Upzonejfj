import { useEffect, useRef, useState } from 'react';
import { ImagePlus, Trash2 } from 'lucide-react';
import { Async, Btn, Card, Label, Msg, inputCls, useAction } from '../../components/kit/Kit.jsx';
import { H1 } from '../../components/kit/Admin.jsx';
import useAsync from '../../lib/useAsync.js';
import { del, get, put, request } from '../../lib/api.js';
import { refreshPublicSettings } from '../../lib/publicSettings.js';

// Chave PIX (texto) e imagem do QR Code (arquivo no R2). Ambos aparecem na tela de pagamento do pedido.
export default function PixAdmin() {
  const state = useAsync(() => get('/admin/settings'), []);
  const [key, setKey] = useState('');
  const [qr, setQr] = useState('');
  const save = useAction();
  const img = useAction();
  const ref = useRef(null);
  useEffect(() => { if (state.data) { setKey(state.data.settings.pix_key || ''); setQr(state.data.settings.pix_qr_key || ''); } }, [state.data]);

  const saveKey = async (e) => {
    e.preventDefault();
    const r = await save.run(() => put('/admin/settings', { pix_key: key }), 'Chave PIX salva. Já aparece na tela de pagamento.');
    if (r) refreshPublicSettings();
  };
  const send = async (e) => {
    const file = e.target.files?.[0]; e.target.value = '';
    if (!file) return;
    const form = new FormData(); form.set('file', file);
    const r = await img.run(() => request('/admin/pix/qr', { method: 'POST', form }), 'QR Code salvo. Já aparece na tela de pagamento.');
    if (r) { setQr(r.qr_key); refreshPublicSettings(); }
  };
  const remove = async () => {
    if (!window.confirm('Remover o QR Code do PIX? A tela de pagamento deixa de mostrá-lo.')) return;
    const r = await img.run(() => del('/admin/pix/qr'), 'QR Code removido.');
    if (r) { setQr(''); refreshPublicSettings(); }
  };

  return (
    <div className="space-y-6">
      <H1>PIX</H1>
      <Async state={state}>{() => (<>
        <Card>
          <form onSubmit={saveKey} className="space-y-3">
            <h2 className="text-lg font-bold">Chave PIX</h2>
            <Label text="Chave PIX (CPF/CNPJ, e-mail, telefone, chave aleatória ou “copia e cola”)">
              <input className={inputCls} value={key} maxLength={500} onChange={(e) => setKey(e.target.value)} autoComplete="off" />
            </Label>
            <p className="text-xs text-silver-400">Deixe vazio para não exibir a chave. A chave e o QR Code são exibidos exatamente como cadastrados aqui: confira se pertencem à mesma conta.</p>
            <Msg m={save.msg} />
            <Btn type="submit" busy={save.busy}>Salvar chave PIX</Btn>
          </form>
        </Card>
        <Card className="space-y-3">
          <h2 className="text-lg font-bold">QR Code do PIX</h2>
          <div className="grid h-56 w-56 place-items-center overflow-hidden rounded-xl border border-silver-400/20 bg-white">
            {qr ? <img src={`/api/${qr}`} alt="QR Code do PIX cadastrado" className="h-full w-full object-contain" /> : <span className="px-4 text-center text-sm text-slate-500">Nenhum QR Code cadastrado</span>}
          </div>
          <input ref={ref} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={send} aria-label="Escolher imagem do QR Code" />
          <div className="flex flex-wrap gap-2">
            <Btn variant="ghost" busy={img.busy} onClick={() => ref.current?.click()}><ImagePlus className="h-4 w-4" />{qr ? 'Substituir QR Code' : 'Cadastrar QR Code'}</Btn>
            {qr && <Btn variant="danger" disabled={img.busy} onClick={remove}><Trash2 className="h-4 w-4" />Remover</Btn>}
          </div>
          <p className="text-xs text-silver-400">JPG, PNG ou WEBP, até 5 MB.</p>
          <Msg m={img.msg} />
        </Card>
      </>)}</Async>
    </div>
  );
}
