// Prepara a foto de perfil no navegador: corta em quadrado (centro) e reduz para até 512 px em JPEG.
// Fotos de celular têm vários MB; assim o envio é rápido e o servidor recebe sempre um arquivo pequeno.
export const AVATAR_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_PICK = 25 * 1024 * 1024;

async function decode(file) {
  if (typeof createImageBitmap === 'function') {
    try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { /* tenta o método clássico */ }
  }
  const url = URL.createObjectURL(file);
  try {
    return await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('decode')); i.src = url; });
  } finally { URL.revokeObjectURL(url); }
}

export async function prepareAvatar(file, size = 512) {
  if (!file) throw new Error('Escolha uma imagem.');
  if (file.type && !AVATAR_TYPES.includes(file.type)) throw new Error('Use uma imagem JPG, PNG ou WEBP.');
  if (file.size > MAX_PICK) throw new Error('A imagem é muito grande. Escolha uma de até 25 MB.');
  let img;
  try { img = await decode(file); } catch { throw new Error('Não foi possível ler esta imagem. Use JPG, PNG ou WEBP.'); }
  const w = img.width || img.naturalWidth, h = img.height || img.naturalHeight;
  const side = Math.min(w, h), out = Math.min(size, side);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = out;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff'; // PNG com transparência vira fundo branco no JPEG
  ctx.fillRect(0, 0, out, out);
  ctx.drawImage(img, (w - side) / 2, (h - side) / 2, side, side, 0, 0, out, out);
  img.close?.();
  const blob = await new Promise((ok) => canvas.toBlob(ok, 'image/jpeg', 0.9));
  if (!blob) throw new Error('Não foi possível preparar a imagem.');
  return new File([blob], 'foto.jpg', { type: 'image/jpeg' });
}
