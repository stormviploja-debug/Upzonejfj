import { useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Save, Trash2 } from 'lucide-react';
import { useContent } from '../../context/ContentContext.jsx';
import { cleanDeep } from '../../lib/clean.js';
import Button from '../ui/Button.jsx';
import Field from './Field.jsx';
import StatusMessage from './StatusMessage.jsx';

/**
 * Editor genérico de listas (produtos, notícias, equipe, imagens).
 * A ordem da lista é a ordem de exibição no site.
 */
export default function ListEditor({ contentKey, title, subtitle, fields, newItem, itemLabel, itemSub, renderPreview, addLabel = 'Adicionar' }) {
  const { content, saveContent } = useContent();
  const [items, setItems] = useState(() => JSON.parse(JSON.stringify(content[contentKey] || [])));
  const [selectedId, setSelectedId] = useState(items[0]?.id ?? null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState(null);
  const [confirmId, setConfirmId] = useState(null);

  const selected = items.find((i) => i.id === selectedId) || null;

  const change = (next) => {
    setItems(next);
    setDirty(true);
    setStatus(null);
  };
  const update = (name, value) => change(items.map((i) => (i.id === selectedId ? { ...i, [name]: value } : i)));
  const add = () => {
    const item = { id: crypto.randomUUID(), ...newItem() };
    change([item, ...items]);
    setSelectedId(item.id);
  };
  const remove = (id) => {
    const next = items.filter((i) => i.id !== id);
    change(next);
    setSelectedId(next[0]?.id ?? null);
    setConfirmId(null);
  };
  const move = (id, dir) => {
    const idx = items.findIndex((i) => i.id === id);
    const to = idx + dir;
    if (to < 0 || to >= items.length) return;
    const next = [...items];
    [next[idx], next[to]] = [next[to], next[idx]];
    change(next);
  };
  const save = async () => {
    setSaving(true);
    setStatus(null);
    try {
      const clean = cleanDeep(items);
      await saveContent(contentKey, clean);
      setItems(clean);
      setDirty(false);
      setStatus({ ok: true, msg: 'Alterações salvas. O site já foi atualizado.' });
    } catch (e) {
      setStatus({ ok: false, msg: `Não foi possível salvar: ${e.message}` });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-silver-400">{subtitle}</p>}
        </div>
        <Button onClick={save} disabled={!dirty || saving}>
          <Save className="h-4 w-4" aria-hidden="true" /> {saving ? 'Salvando...' : 'Salvar alterações'}
        </Button>
      </div>
      <div className="mt-4"><StatusMessage status={status} /></div>
      {dirty && !status && <p className="mt-4 text-sm text-amber-300">Há alterações que ainda não foram salvas.</p>}

      <div className="mt-6 grid gap-6 lg:grid-cols-[320px_1fr]">
        <div>
          <Button variant="ghost" onClick={add} className="mb-3 w-full"><Plus className="h-4 w-4" aria-hidden="true" /> {addLabel}</Button>
          {items.length === 0 && <p className="panel p-4 text-sm text-silver-400">Nenhum item ainda. Use o botão acima para criar o primeiro.</p>}
          <ul className="space-y-2">
            {items.map((item, idx) => (
              <li key={item.id} className={`panel flex items-center gap-1 p-2 ${item.id === selectedId ? 'border-brand-400/60' : ''}`}>
                <button type="button" onClick={() => { setSelectedId(item.id); setConfirmId(null); }} className="min-w-0 flex-1 rounded px-2 py-1.5 text-left">
                  <span className="block truncate text-sm font-semibold text-silver-100">{itemLabel(item) || 'Sem título'}</span>
                  {itemSub && <span className="block truncate text-xs text-silver-400">{itemSub(item)}</span>}
                </button>
                <button type="button" aria-label="Mover para cima" disabled={idx === 0} onClick={() => move(item.id, -1)} className="rounded p-1.5 text-silver-300 hover:bg-white/5 disabled:opacity-30"><ArrowUp className="h-4 w-4" /></button>
                <button type="button" aria-label="Mover para baixo" disabled={idx === items.length - 1} onClick={() => move(item.id, 1)} className="rounded p-1.5 text-silver-300 hover:bg-white/5 disabled:opacity-30"><ArrowDown className="h-4 w-4" /></button>
              </li>
            ))}
          </ul>
        </div>

        {selected ? (
          <section className="panel space-y-5 p-6" aria-label="Editar item">
            {fields.map((f) => (
              <Field key={`${selected.id}-${f.name || f.label}`} field={f} value={selected[f.name]} images={content.images} onChange={(v) => update(f.name, v)} />
            ))}
            {renderPreview && renderPreview(selected)}
            <div className="flex flex-wrap items-center gap-3 border-t border-silver-400/10 pt-5">
              {confirmId === selected.id ? (
                <>
                  <span className="text-sm text-silver-200">Apagar este item?</span>
                  <Button variant="danger" onClick={() => remove(selected.id)}>Sim, apagar</Button>
                  <Button variant="ghost" onClick={() => setConfirmId(null)}>Cancelar</Button>
                </>
              ) : (
                <Button variant="danger" onClick={() => setConfirmId(selected.id)}><Trash2 className="h-4 w-4" aria-hidden="true" /> Apagar item</Button>
              )}
            </div>
          </section>
        ) : (
          <p className="panel p-6 text-silver-400">Selecione um item na lista para editar.</p>
        )}
      </div>
    </div>
  );
}
