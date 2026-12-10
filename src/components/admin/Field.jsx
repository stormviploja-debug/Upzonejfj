import { useId, useState } from 'react';
import SmartImage from '../ui/SmartImage.jsx';

export const inputCls =
  'w-full rounded-md border border-silver-400/20 bg-ink-900 px-3 py-2.5 text-sm text-silver-100 placeholder:text-silver-400/40 focus:border-brand-400 focus:outline-none focus:ring-1 focus:ring-brand-400';

// "lines": uma linha = um item. "pairs": "campo1 | campo2" por linha.
function LinesInput({ id, field, value, onChange }) {
  const toText = (v) =>
    field.type === 'pairs'
      ? (v || []).map((p) => `${p[field.keys[0]] ?? ''} | ${p[field.keys[1]] ?? ''}`).join('\n')
      : (v || []).join('\n');

  const parse = (text) => {
    const lines = text.split('\n');
    if (field.type !== 'pairs') return lines;
    return lines.map((line) => {
      const i = line.indexOf('|');
      const a = i === -1 ? line : line.slice(0, i);
      const b = i === -1 ? '' : line.slice(i + 1);
      return { [field.keys[0]]: a.trim(), [field.keys[1]]: b.trim() };
    });
  };

  const [text, setText] = useState(() => toText(value));
  return (
    <textarea
      id={id}
      rows={field.rows || 5}
      className={inputCls}
      value={text}
      placeholder={field.placeholder}
      onChange={(e) => {
        setText(e.target.value);
        onChange(parse(e.target.value));
      }}
    />
  );
}

function ImageInput({ id, value, onChange, images }) {
  return (
    <div className="space-y-2">
      <input id={id} type="url" className={inputCls} value={value || ''} placeholder="https://..." onChange={(e) => onChange(e.target.value)} />
      {images.length > 0 && (
        <select
          className={inputCls}
          value=""
          aria-label="Escolher da biblioteca de imagens"
          onChange={(e) => e.target.value && onChange(e.target.value)}
        >
          <option value="">Escolher da biblioteca de imagens...</option>
          {images.map((img) => <option key={img.id} value={img.url}>{img.name || img.url}</option>)}
        </select>
      )}
      {value && <SmartImage src={value} alt="Pré-visualização" className="max-w-[220px] rounded border border-silver-400/10" />}
    </div>
  );
}

export default function Field({ field, value, onChange, images = [] }) {
  const id = useId();

  if (field.type === 'heading') {
    return <h3 className="border-b border-silver-400/10 pb-2 pt-4 text-base font-bold text-silver-100">{field.label}</h3>;
  }

  if (field.type === 'checkbox') {
    return (
      <label className="flex cursor-pointer items-center gap-3 text-sm text-silver-200">
        <input
          type="checkbox"
          className="h-4 w-4 accent-brand-500"
          checked={Boolean(value)}
          onChange={(e) => onChange(e.target.checked)}
        />
        {field.label}
      </label>
    );
  }

  let control;
  switch (field.type) {
    case 'textarea':
      control = <textarea id={id} rows={field.rows || 5} className={inputCls} value={value || ''} placeholder={field.placeholder} onChange={(e) => onChange(e.target.value)} />;
      break;
    case 'select':
      control = (
        <select id={id} className={inputCls} value={value || ''} onChange={(e) => onChange(e.target.value)}>
          {field.options.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      );
      break;
    case 'lines':
    case 'pairs':
      control = <LinesInput id={id} field={field} value={value} onChange={onChange} />;
      break;
    case 'image':
      control = <ImageInput id={id} value={value} onChange={onChange} images={images} />;
      break;
    default:
      control = (
        <input
          id={id}
          type={field.type || 'text'}
          className={inputCls}
          value={value ?? ''}
          placeholder={field.placeholder}
          required={field.required}
          onChange={(e) => onChange(e.target.value)}
        />
      );
  }

  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold text-silver-200">
        {field.label}
        {field.required && <span className="text-brand-400"> *</span>}
      </label>
      {control}
      {field.help && <p className="mt-1.5 text-xs text-silver-400">{field.help}</p>}
    </div>
  );
}
