import { useState } from 'react';
import { Save } from 'lucide-react';
import { useContent } from '../../context/ContentContext.jsx';
import { cleanDeep } from '../../lib/clean.js';
import Button from '../ui/Button.jsx';
import Field from './Field.jsx';
import StatusMessage from './StatusMessage.jsx';

// Formulário genérico para as configurações gerais do site (settings).
export default function SettingsForm({ title, subtitle, fields }) {
  const { content, saveContent } = useContent();
  const [draft, setDraft] = useState(() => JSON.parse(JSON.stringify(content.settings)));
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState(null);

  const set = (name, value) => {
    setDraft((d) => ({ ...d, [name]: value }));
    setDirty(true);
    setStatus(null);
  };

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setStatus(null);
    try {
      const clean = cleanDeep({ ...content.settings, ...draft });
      await saveContent('settings', clean);
      setDirty(false);
      setStatus({ ok: true, msg: 'Configurações salvas. O site já foi atualizado.' });
    } catch (err) {
      setStatus({ ok: false, msg: `Não foi possível salvar: ${err.message}` });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-silver-400">{subtitle}</p>}
        </div>
        <button
          type="submit"
          disabled={!dirty || saving}
          className="inline-flex items-center gap-2 rounded-md bg-brand-600 px-5 py-3 text-sm font-semibold text-white shadow-neon transition hover:bg-brand-500 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Save className="h-4 w-4" aria-hidden="true" /> {saving ? 'Salvando...' : 'Salvar alterações'}
        </button>
      </div>
      <div className="mt-4"><StatusMessage status={status} /></div>
      <div className="panel mt-6 space-y-5 p-6">
        {fields.map((f) => (
          <Field key={f.name || f.label} field={f} value={draft[f.name]} onChange={(v) => set(f.name, v)} />
        ))}
      </div>
    </form>
  );
}
