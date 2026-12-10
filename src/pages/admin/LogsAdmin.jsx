import { useState } from 'react';
import { Async, Badge, inputCls } from '../../components/kit/Kit.jsx';
import { H1, Pager, TableWrap, Td, Th } from '../../components/kit/Admin.jsx';
import useAsync from '../../lib/useAsync.js';
import { get } from '../../lib/api.js';
import { dt } from '../../lib/money.js';

export default function LogsAdmin() {
  const [f, setF] = useState({ q: '', ator: '', acao: '', entidade: '', resultado: '', page: 1 });
  const qs = new URLSearchParams(Object.fromEntries(Object.entries(f).filter(([, v]) => v)));
  const state = useAsync(() => get(`/admin/logs?${qs}`), [qs.toString()]);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value, page: 1 });
  return (
    <div>
      <H1>Logs de auditoria</H1>
      <div className="mb-3 grid gap-2 sm:grid-cols-5">
        <input className={inputCls} placeholder="Buscar (detalhes/ID)" value={f.q} onChange={set('q')} />
        <input className={inputCls} placeholder="Responsável" value={f.ator} onChange={set('ator')} />
        <input className={inputCls} placeholder="Ação (ex.: pedido)" value={f.acao} onChange={set('acao')} />
        <input className={inputCls} placeholder="Registro (ex.: order)" value={f.entidade} onChange={set('entidade')} />
        <select className={inputCls} value={f.resultado} onChange={set('resultado')}><option value="">Qualquer resultado</option><option value="ok">ok</option><option value="erro">erro</option><option value="falha">falha</option></select>
      </div>
      <Async state={state}>{(d) => (<>
        <TableWrap><thead><tr><Th>Data</Th><Th>Responsável</Th><Th>Ação</Th><Th>Registro</Th><Th>Detalhes</Th><Th>Resultado</Th></tr></thead>
          <tbody className="divide-y divide-silver-400/10">{d.logs.map((l) => <tr key={l.id}><Td>{dt(l.created_at)}</Td><Td>{l.actor}</Td><Td>{l.action}</Td><Td>{l.entity}{l.entity_id ? ` #${l.entity_id}` : ''}</Td><Td className="max-w-xs break-words text-xs text-silver-400">{l.details}</Td><Td><Badge tone={l.result === 'ok' ? 'green' : 'red'}>{l.result}</Badge></Td></tr>)}</tbody></TableWrap>
        <Pager page={d.page} size={d.size} total={d.total} onPage={(p) => setF({ ...f, page: p })} />
        <p className="mt-2 text-xs text-silver-400">Os registros são somente-leitura: o banco bloqueia alteração e exclusão.</p>
      </>)}</Async>
    </div>
  );
}
