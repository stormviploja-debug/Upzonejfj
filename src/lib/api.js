// Cliente da API (Cloudflare Pages Functions). Nenhum segredo é armazenado no browser.
export const apiEnabled = import.meta.env.VITE_API_ENABLED !== 'false';

async function request(path, { method = 'GET', body, formData } = {}) {
  const headers = { 'X-Requested-With': 'upzone' };
  if (!formData) headers['Content-Type'] = 'application/json';
  const res = await fetch(`/api${path}`, {
    method,
    credentials: 'same-origin',
    headers,
    body: formData || (body === undefined ? undefined : JSON.stringify(body)),
  });
  let data = null;
  try { data = await res.json(); } catch { /* resposta binária */ }
  if (!res.ok) {
    const err = new Error(data?.error || `Erro ${res.status}`);
    err.status = res.status; err.details = data;
    throw err;
  }
  return data;
}

export const getContent = () => request('/content');
export const me = () => request('/auth/me');
export const login = async (username, password) => {
  try { return await request('/auth/login', { method: 'POST', body: { username, password } }); }
  catch (error) {
    if (error.status !== 401) throw error;
    return request('/auth/staff-login', { method: 'POST', body: { username, password } });
  }
};
export const logout = () => request('/auth/logout', { method: 'POST' });
export const saveContent = (key, value) => request(`/admin/content/${key}`, { method: 'PUT', body: value });
export const getStats = () => request('/admin/stats');

export const customerRegister = (body) => request('/customer/register', { method: 'POST', body });
export const customerLogin = (body) => request('/customer/login', { method: 'POST', body });
export const customerLogout = () => request('/customer/logout', { method: 'POST' });
export const customerMe = () => request('/customer/me');
export const verifyEmail = (token) => request('/customer/verify-email', { method: 'POST', body: { token } });
export const resendVerification = (email) => request('/customer/resend-verification', { method: 'POST', body: { email } });
export const forgotPassword = (email) => request('/customer/forgot-password', { method: 'POST', body: { email } });
export const resetPassword = (body) => request('/customer/reset-password', { method: 'POST', body });
export const updateProfile = (displayName) => request('/customer/profile', { method: 'PATCH', body: { displayName } });
export const createOrder = (body) => request('/customer/orders', { method: 'POST', body });
export const uploadOrderProof = (orderId, file) => { const form = new FormData(); form.append('proof', file); return request(`/customer/orders/${encodeURIComponent(orderId)}/proof`, { method: 'POST', formData: form }); };
export const createTicket = (body) => request('/customer/tickets', { method: 'POST', body });
export const getTicket = (id) => request(`/customer/tickets/${encodeURIComponent(id)}`);
export const replyTicket = (id, message) => request(`/customer/tickets/${encodeURIComponent(id)}/messages`, { method: 'POST', body: { message } });
export const validateCoupon = (code, subtotalCents) => request('/coupons/validate', { method: 'POST', body: { code, subtotalCents } });
export const getAdmin = (path) => request(`/admin/platform/${path}`);
export const adminAction = (path, method = 'POST', body) => request(`/admin/platform/${path}`, { method, body });
export const adminDelete = (path) => request(`/admin/platform/${path}`, { method: 'DELETE' });
export const uploadAsset = (file) => { const form = new FormData(); form.append('file', file); return request('/admin/platform/upload', { method: 'POST', formData: form }); };

export function track() {
  if (!apiEnabled || !import.meta.env.PROD) return;
  try { if (sessionStorage.getItem('upzone_visit')) return; sessionStorage.setItem('upzone_visit', '1'); }
  catch { return; }
  request('/track', { method: 'POST', body: {} }).catch(() => {});
}
