// Cliente da API (Cloudflare Pages Functions em /functions/api).
// Em "npm run dev" a API fica desligada e o site usa o conteúdo padrão.
export const apiEnabled = import.meta.env.VITE_API_ENABLED !== 'false';

export async function request(path, { method = 'GET', body, form } = {}) {
  const headers = { 'X-Requested-With': 'upzone' };
  if (!form) headers['Content-Type'] = 'application/json';
  const res = await fetch(`/api${path}`, {
    method,
    credentials: 'same-origin',
    headers,
    body: form ? form : body === undefined ? undefined : JSON.stringify(body),
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    /* resposta sem JSON */
  }
  if (!res.ok) {
    const err = new Error(data?.error || `Erro ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export const getContent = () => request('/content');
export const me = () => request('/auth/me');
export const login = (username, password) => request('/auth/login', { method: 'POST', body: { username, password } });
export const logout = () => request('/auth/logout', { method: 'POST' });
export const saveContent = (key, value) => request(`/admin/content/${key}`, { method: 'PUT', body: value });
export const getStats = () => request('/admin/stats');

// Conta uma visita por sessão do navegador.
export function track() {
  if (!apiEnabled || !import.meta.env.PROD) return;
  try {
    if (sessionStorage.getItem('upzone_visit')) return;
    sessionStorage.setItem('upzone_visit', '1');
  } catch {
    return;
  }
  request('/track', { method: 'POST', body: {} }).catch(() => {});
}

// ---- loja / conta / painel (todas as chamadas passam pelo backend, que valida permissões) ----
export const get = (path) => request(path);
export const post = (path, body) => request(path, { method: 'POST', body: body ?? {} });
export const put = (path, body) => request(path, { method: 'PUT', body });
export const del = (path) => request(path, { method: 'DELETE' });
export const upload = (path, file, extra = {}) => {
  const form = new FormData();
  Object.entries(extra).forEach(([k, v]) => form.set(k, v));
  if (file) form.set('file', file);
  return request(path, { method: 'POST', form });
};
