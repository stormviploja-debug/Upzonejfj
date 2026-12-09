// Planos com o mesmo nome viram um único VIP com várias durações para escolher (usado na loja e na página /vip).
// A imagem, a descrição e os benefícios vêm do primeiro plano que os tiver; as opções seguem a ordem definida no painel.
export const vipSlug = (name) => String(name || '').trim().toLowerCase().replace(/\s+/g, '-');
export function groupPlans(plans) {
  const map = new Map();
  plans.forEach((p) => {
    const k = p.name.trim().toLowerCase();
    if (!map.has(k)) map.set(k, { key: k, name: p.name, description: p.description, benefits: p.benefits || [], image_url: p.image_url || null, options: [] });
    const g = map.get(k);
    if (!g.description && p.description) g.description = p.description;
    if (!g.benefits.length && p.benefits?.length) g.benefits = p.benefits;
    if (!g.image_url && p.image_url) g.image_url = p.image_url;
    g.options.push(p);
  });
  map.forEach((g) => g.options.sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0) || a.duration_days - b.duration_days));
  return [...map.values()];
}
