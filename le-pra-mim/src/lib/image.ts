/** Carregamento e preparo da imagem para o OCR (no aparelho). */
import { detectPaper, isFullFrame, warp, type Point } from './perspective';

/** Fotos de celular passam de 12 MP; 2400 px no lado maior bastam para o OCR e poupam memória. */
const MAX_SIDE = 2400;

export async function loadImage(file: Blob): Promise<HTMLCanvasElement> {
  // imageOrientation: respeita a rotação EXIF das fotos do celular
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const s = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * s);
  c.height = Math.round(bmp.height * s);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  return c;
}

export function rotate90(src: HTMLCanvasElement): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = src.height;
  c.height = src.width;
  const ctx = c.getContext('2d')!;
  ctx.translate(c.width, 0);
  ctx.rotate(Math.PI / 2);
  ctx.drawImage(src, 0, 0);
  return c;
}

export function cropPerspective(src: HTMLCanvasElement, corners: Point[]): HTMLCanvasElement {
  if (isFullFrame(corners, src.width, src.height)) return src;
  const data = src.getContext('2d')!.getImageData(0, 0, src.width, src.height);
  const out = warp(data, corners);
  const c = document.createElement('canvas');
  c.width = out.width;
  c.height = out.height;
  c.getContext('2d')!.putImageData(out, 0, 0);
  return c;
}

/**
 * Tons de cinza + esticamento de contraste (ignora 1% dos extremos).
 * Ajuda muito em fotos com sombra ou papel amarelado.
 */
export function enhanceForOcr(src: HTMLCanvasElement): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = src.width;
  c.height = src.height;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(src, 0, 0);
  const img = ctx.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  const hist = new Uint32Array(256);
  for (let i = 0; i < d.length; i += 4) {
    const g = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000;
    d[i] = g;
    hist[g | 0]++;
  }
  const total = d.length / 4;
  let lo = 0;
  let hi = 255;
  for (let acc = 0; lo < 255 && (acc += hist[lo]) < total * 0.01; lo++);
  for (let acc = 0; hi > 0 && (acc += hist[hi]) < total * 0.01; hi--);
  const range = Math.max(1, hi - lo);
  for (let i = 0; i < d.length; i += 4) {
    const v = Math.max(0, Math.min(255, ((d[i] - lo) * 255) / range));
    d[i] = d[i + 1] = d[i + 2] = v;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/** Cantos iniciais sugeridos: uma margem pequena dentro da foto. */
export function defaultCorners(w: number, h: number, inset = 0.04): Point[] {
  const ix = w * inset;
  const iy = h * inset;
  return [
    { x: ix, y: iy },
    { x: w - ix, y: iy },
    { x: w - ix, y: h - iy },
    { x: ix, y: h - iy },
  ];
}

/** Cantos do papel detectados automaticamente (ou a sugestão padrão, se não achar). */
export function suggestCorners(src: HTMLCanvasElement): { corners: Point[]; detected: boolean } {
  const scale = Math.min(1, 240 / Math.max(src.width, src.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(src.width * scale));
  c.height = Math.max(1, Math.round(src.height * scale));
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(src, 0, 0, c.width, c.height);
  const found = detectPaper(ctx.getImageData(0, 0, c.width, c.height));
  if (!found) return { corners: defaultCorners(src.width, src.height), detected: false };
  // volta para a escala da foto original
  const k = 1 / scale;
  return {
    corners: found.map((p) => ({ x: Math.min(src.width, p.x * k), y: Math.min(src.height, p.y * k) })),
    detected: true,
  };
}
