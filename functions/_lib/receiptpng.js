// Converte o SVG do comprovante em PNG (o Discord só mostra PNG/JPG como imagem; SVG vira arquivo para baixar).
//  - Usa @resvg/resvg-wasm (versão fixa no package.json). O .wasm é carregado só na primeira vez que alguém precisa do PNG,
//    então login, loja e o restante da API não pagam nada por isso.
//  - A imagem é desenhada a partir do mesmo SVG do comprovante já gerado (receipt.js): mesma arte azul, mesmos dados do pedido.
//  - Em testes (Node) o carregador do .wasm é trocado por setRasterizer(); em produção nada é simulado.
let custom = null;
let ready = null;

export const setRasterizer = (fn) => { custom = fn; };

async function loadResvg() {
  const [{ initWasm, Resvg }, wasm] = await Promise.all([
    import('@resvg/resvg-wasm'),
    import('@resvg/resvg-wasm/index_bg.wasm'),
  ]);
  await initWasm(wasm.default);
  return Resvg;
}

// Devolve Uint8Array com o PNG (1378×704, tamanho original da arte). Lança erro se não conseguir renderizar.
export async function svgToPng(svg) {
  if (custom) return custom(svg);
  if (!ready) ready = loadResvg().catch((e) => { ready = null; throw e; }); // falha de carga não fica "presa": a próxima tentativa recarrega
  const Resvg = await ready;
  const r = new Resvg(svg, { fitTo: { mode: 'original' } });
  try { return r.render().asPng(); } finally { r.free?.(); }
}
