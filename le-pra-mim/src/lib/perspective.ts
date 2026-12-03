/**
 * Correção de perspectiva: transforma o quadrilátero marcado pela pessoa (os 4 cantos do
 * papel na foto) em um retângulo, como um scanner de bolso. Tudo no aparelho.
 */

export interface Point {
  x: number;
  y: number;
}

/** Resolve Ax = b (8x8) por eliminação de Gauss com pivoteamento. */
function solve(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-12) throw new Error('Cantos inválidos');
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((row, i) => row[n] / row[i]);
}

/**
 * Homografia que leva cada ponto `from[i]` em `to[i]`.
 * Retorna [a,b,c,d,e,f,g,h] para: x' = (ax+by+c)/(gx+hy+1), y' = (dx+ey+f)/(gx+hy+1)
 */
export function homography(from: Point[], to: Point[]): number[] {
  const A: number[][] = [];
  const b: number[] = [];
  for (let i = 0; i < 4; i++) {
    const { x, y } = from[i];
    const { x: u, y: v } = to[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  }
  return solve(A, b);
}

export function applyH(h: number[], p: Point): Point {
  const w = h[6] * p.x + h[7] * p.y + 1;
  return { x: (h[0] * p.x + h[1] * p.y + h[2]) / w, y: (h[3] * p.x + h[4] * p.y + h[5]) / w };
}

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** Tamanho do retângulo de saída a partir dos lados do quadrilátero (cantos: TL, TR, BR, BL). */
export function outputSize(c: Point[], maxSide = 2200): { w: number; h: number } {
  let w = Math.max(dist(c[0], c[1]), dist(c[3], c[2]));
  let h = Math.max(dist(c[0], c[3]), dist(c[1], c[2]));
  const s = Math.min(1, maxSide / Math.max(w, h));
  w = Math.max(1, Math.round(w * s));
  h = Math.max(1, Math.round(h * s));
  return { w, h };
}

/** Os cantos estão praticamente no retângulo da imagem inteira? Então não precisa corrigir. */
export function isFullFrame(c: Point[], w: number, h: number, tol = 0.01): boolean {
  const full = [
    { x: 0, y: 0 },
    { x: w, y: 0 },
    { x: w, y: h },
    { x: 0, y: h },
  ];
  return c.every((p, i) => dist(p, full[i]) <= tol * Math.max(w, h));
}

/**
 * Gera a imagem "escaneada" com amostragem bilinear.
 * Mapeia cada pixel de saída de volta para a foto (homografia inversa).
 */
export function warp(src: ImageData, corners: Point[], maxSide = 2200): ImageData {
  const { w, h } = outputSize(corners, maxSide);
  const rect = [
    { x: 0, y: 0 },
    { x: w - 1, y: 0 },
    { x: w - 1, y: h - 1 },
    { x: 0, y: h - 1 },
  ];
  const H = homography(rect, corners);
  const out = new ImageData(w, h);
  const s = src.data;
  const d = out.data;
  const sw = src.width;
  const sh = src.height;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const den = H[6] * x + H[7] * y + 1;
      const fx = (H[0] * x + H[1] * y + H[2]) / den;
      const fy = (H[3] * x + H[4] * y + H[5]) / den;
      const o = (y * w + x) * 4;
      if (fx < 0 || fy < 0 || fx > sw - 1 || fy > sh - 1) {
        d[o] = d[o + 1] = d[o + 2] = 255;
        d[o + 3] = 255;
        continue;
      }
      const x0 = Math.floor(fx);
      const y0 = Math.floor(fy);
      const x1 = Math.min(x0 + 1, sw - 1);
      const y1 = Math.min(y0 + 1, sh - 1);
      const ax = fx - x0;
      const ay = fy - y0;
      const i00 = (y0 * sw + x0) * 4;
      const i10 = (y0 * sw + x1) * 4;
      const i01 = (y1 * sw + x0) * 4;
      const i11 = (y1 * sw + x1) * 4;
      for (let k = 0; k < 3; k++) {
        const top = s[i00 + k] * (1 - ax) + s[i10 + k] * ax;
        const bot = s[i01 + k] * (1 - ax) + s[i11 + k] * ax;
        d[o + k] = top * (1 - ay) + bot * ay;
      }
      d[o + 3] = 255;
    }
  }
  return out;
}

interface Pixels {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

/** Limiar de Otsu sobre um histograma de 256 tons. */
export function otsu(hist: ArrayLike<number>, total: number): number {
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0;
  let wB = 0;
  let best = 0;
  let thr = 127;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) ** 2;
    if (between > best) {
      best = between;
      thr = t;
    }
  }
  return thr;
}

/**
 * Encontra o papel na foto: maior região clara (papel sobre fundo mais escuro) e seus
 * 4 cantos (TL, TR, BR, BL). Trabalha numa versão pequena da imagem, então é instantâneo.
 * Retorna null quando não há um papel claro e bem definido; aí a pessoa ajusta à mão.
 */
export function detectPaper(img: Pixels): Point[] | null {
  const { data, width: w, height: h } = img;
  const gray = new Uint8Array(w * h);
  const hist = new Uint32Array(256);
  for (let i = 0; i < w * h; i++) {
    const g = (data[i * 4] * 299 + data[i * 4 + 1] * 587 + data[i * 4 + 2] * 114) / 1000;
    gray[i] = g;
    hist[g | 0]++;
  }
  const thr = otsu(hist, w * h);
  const label = new Int32Array(w * h).fill(-1);
  let bestSize = 0;
  let bestId = -1;
  const stack: number[] = [];
  let id = 0;
  for (let s = 0; s < w * h; s++) {
    if (gray[s] <= thr || label[s] !== -1) continue;
    let size = 0;
    stack.push(s);
    label[s] = id;
    while (stack.length) {
      const p = stack.pop()!;
      size++;
      const x = p % w;
      const y = (p - x) / w;
      if (x > 0 && gray[p - 1] > thr && label[p - 1] === -1) (label[p - 1] = id), stack.push(p - 1);
      if (x < w - 1 && gray[p + 1] > thr && label[p + 1] === -1) (label[p + 1] = id), stack.push(p + 1);
      if (y > 0 && gray[p - w] > thr && label[p - w] === -1) (label[p - w] = id), stack.push(p - w);
      if (y < h - 1 && gray[p + w] > thr && label[p + w] === -1) (label[p + w] = id), stack.push(p + w);
    }
    if (size > bestSize) {
      bestSize = size;
      bestId = id;
    }
    id++;
  }
  const area = bestSize / (w * h);
  if (bestId < 0 || area < 0.12 || area > 0.97) return null;

  // Cantos pelos pontos extremos das diagonais
  let tl = { x: 0, y: 0, v: Infinity };
  let br = { x: 0, y: 0, v: -Infinity };
  let tr = { x: 0, y: 0, v: -Infinity };
  let bl = { x: 0, y: 0, v: Infinity };
  for (let p = 0; p < w * h; p++) {
    if (label[p] !== bestId) continue;
    const x = p % w;
    const y = (p - x) / w;
    if (x + y < tl.v) tl = { x, y, v: x + y };
    if (x + y > br.v) br = { x, y, v: x + y };
    if (x - y > tr.v) tr = { x, y, v: x - y };
    if (x - y < bl.v) bl = { x, y, v: x - y };
  }
  const corners = [tl, tr, br, bl].map(({ x, y }) => ({ x, y }));
  // Quadrilátero muito torto ou pequeno demais: melhor não arriscar
  const { w: ow, h: oh } = outputSize(corners, Infinity);
  if (ow < w * 0.25 || oh < h * 0.25) return null;
  return corners;
}
