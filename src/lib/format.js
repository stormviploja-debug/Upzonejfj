export function formatDate(date) {
  if (!date) return '';
  const d = new Date(`${date}T12:00:00`);
  if (Number.isNaN(d.getTime())) return date;
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
}

export const byDateDesc = (a, b) => String(b.date || '').localeCompare(String(a.date || ''));

export const paragraphs = (text) =>
  String(text || '').split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);

export const initials = (name) =>
  String(name || '?').trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase() || '').join('') || '?';
