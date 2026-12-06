// Remove linhas vazias de listas antes de salvar.
export function cleanDeep(value) {
  if (Array.isArray(value)) {
    return value
      .map(cleanDeep)
      .filter((item) => {
        if (typeof item === 'string') return item.trim() !== '';
        if (item && typeof item === 'object') {
          return 'id' in item || Object.values(item).some((v) => (typeof v === 'string' ? v.trim() !== '' : v != null));
        }
        return item != null;
      });
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, cleanDeep(v)]));
  }
  return typeof value === 'string' ? value.trim() : value;
}
