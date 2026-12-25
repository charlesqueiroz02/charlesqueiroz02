/**
 * Personagem em estilo anime desenhada sobre o esqueleto (src/lib/boneco.ts).
 * Corpo com volume (cápsulas afinando), sombreamento "cel" (faixa de sombra dura),
 * contorno escuro, quimono de treino, faixa na testa (hachimaki) com pontas que
 * balançam com o movimento e piscar de olhos.
 */
import { CHAO, type Esqueleto, type Lado, type Pose, type Vista } from './boneco';

type P = [number, number];

export const COR = {
  linha: '#33242a',
  pele: '#ffdcc6',
  peleS: '#efb196',
  roupa: '#fbf7f1',
  roupaS: '#d8cec3',
  calca: '#323a5c',
  calcaS: '#222842',
  cabelo: '#2a2343',
  cabeloS: '#1b1630',
  cabeloL: '#5f5891',
  faixa: '#d8362c',
  faixaS: '#a8241d',
  tenis: '#f4f4f2',
  tenisS: '#c9c9c6',
  olho: '#40305a',
};

const n = (v: number) => v.toFixed(1);
const pt = (p: P) => `${n(p[0])} ${n(p[1])}`;
const sub = (a: P, b: P): P => [a[0] - b[0], a[1] - b[1]];
const add = (a: P, b: P): P => [a[0] + b[0], a[1] + b[1]];
const mul = (a: P, k: number): P => [a[0] * k, a[1] * k];
const len = (a: P) => Math.hypot(a[0], a[1]) || 1;
const LUZ: P = [-0.55, -0.83]; // luz vindo de cima, à esquerda

/** Cápsula afinando de a (largura w1) até b (largura w2). */
function capsula(a: P, b: P, w1: number, w2: number): string {
  const d = sub(b, a);
  const L = len(d);
  const u: P = [d[0] / L, d[1] / L];
  const nn: P = [-u[1], u[0]];
  const r1 = w1 / 2;
  const r2 = w2 / 2;
  const p1 = add(a, mul(nn, r1));
  const p2 = add(b, mul(nn, r2));
  const p3 = add(b, mul(nn, -r2));
  const p4 = add(a, mul(nn, -r1));
  return `M${pt(p1)}L${pt(p2)}A${n(r2)} ${n(r2)} 0 0 0 ${pt(p3)}L${pt(p4)}A${n(r1)} ${n(r1)} 0 0 0 ${pt(p1)}Z`;
}

type Seg = [P, P, number, number, string, string];

/**
 * Cadeia de partes (ex.: coxa → canela → tênis) com sombra "cel".
 * Primeiro todos os contornos, depois os preenchimentos: as articulações ficam sem emenda.
 */
function cadeia(segs: Seg[]): string {
  let contorno = '';
  let sombra = '';
  let luz = '';
  for (const [a, b, w1, w2, base, somb] of segs) {
    const desloc = mul(LUZ, Math.max(w1, w2) * 0.17);
    contorno += `<path d="${capsula(a, b, w1 + 3.2, w2 + 3.2)}" fill="${COR.linha}"/>`;
    sombra += `<path d="${capsula(a, b, w1, w2)}" fill="${somb}"/>`;
    luz += `<path d="${capsula(add(a, desloc), add(b, desloc), w1 * 0.7, w2 * 0.7)}" fill="${base}"/>`;
  }
  return contorno + sombra + luz;
}

const membro = (a: P, b: P, w1: number, w2: number, base: string, sombra: string) => cadeia([[a, b, w1, w2, base, sombra]]);

/** Contorno suave fechado (Catmull-Rom → Bézier). */
function suaveFechado(pts: P[]): string {
  let d = `M${pt(pts[0])}`;
  for (let i = 0; i < pts.length; i++) {
    const p0 = pts[(i - 1 + pts.length) % pts.length];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % pts.length];
    const p3 = pts[(i + 2) % pts.length];
    const c1 = add(p1, mul(sub(p2, p0), 1 / 6));
    const c2 = sub(p2, mul(sub(p3, p1), 1 / 6));
    d += `C${pt(c1)} ${pt(c2)} ${pt(p2)}`;
  }
  return d + 'Z';
}

// ── Cabeças (coordenadas locais: centro em 0,0, olhando para +x na vista de lado) ──

function cabecaFrente(piscando: boolean): string {
  const olho = (x: number) =>
    piscando
      ? `<path d="M${x - 3} 1.6 Q${x} 3 ${x + 3} 1.6" fill="none" stroke="${COR.linha}" stroke-width="1.4" stroke-linecap="round"/>`
      : `<ellipse cx="${x}" cy="1.4" rx="2.7" ry="3.4" fill="#fff" stroke="${COR.linha}" stroke-width=".7"/>` +
        `<ellipse cx="${x + 0.2}" cy="1.9" rx="2" ry="2.8" fill="${COR.olho}"/>` +
        `<ellipse cx="${x + 0.2}" cy="2.6" rx="1.1" ry="1.5" fill="#1a1226"/>` +
        `<circle cx="${x - 0.6}" cy=".5" r=".9" fill="#fff"/>` +
        `<path d="M${x - 3.2} -1.6 Q${x} -3.2 ${x + 3.2} -1.4" fill="none" stroke="${COR.linha}" stroke-width="1.5" stroke-linecap="round"/>`;
  return (
    // cabelo de trás
    `<path d="M-12.5 2 Q-14 -13 0 -14.5 Q14 -13 12.5 2 L13.5 11 L9 7 L-9 7 L-13.5 11 Z" fill="${COR.cabelo}" stroke="${COR.linha}" stroke-width="1.4" stroke-linejoin="round"/>` +
    // rosto
    `<path d="M-10 -3 Q-10.5 7 -4.5 11.5 Q0 14.5 4.5 11.5 Q10.5 7 10 -3 Q10 -11 0 -11 Q-10 -11 -10 -3 Z" fill="${COR.pele}" stroke="${COR.linha}" stroke-width="1.4"/>` +
    `<path d="M10 -3 Q10.5 7 4.5 11.5 Q8 6 7.5 -2 Z" fill="${COR.peleS}" opacity=".7"/>` +
    olho(-4.4) +
    olho(4.4) +
    `<path d="M-6.5 -4.6 L-2.5 -5.2 M2.5 -5.2 L6.5 -4.6" stroke="${COR.cabelo}" stroke-width="1.1" stroke-linecap="round"/>` +
    `<ellipse cx="-6.6" cy="5.6" rx="1.9" ry="1" fill="#ff8f8f" opacity=".45"/><ellipse cx="6.6" cy="5.6" rx="1.9" ry="1" fill="#ff8f8f" opacity=".45"/>` +
    `<path d="M-1.6 8.4 Q0 9.4 1.6 8.4" fill="none" stroke="${COR.linha}" stroke-width="1" stroke-linecap="round"/>` +
    // franja pontuda
    `<path d="M-12 1 Q-13 -13 0 -14 Q13 -13 12 1 L10 -4 L8.5 1.5 L6 -5 L3.5 -.5 L1 -6.5 L-1.5 -1 L-4.5 -6 L-6.5 0 L-9 -5 Z" fill="${COR.cabelo}" stroke="${COR.linha}" stroke-width="1.3" stroke-linejoin="round"/>` +
    `<path d="M-7 -11 Q-2 -13.2 4 -12" fill="none" stroke="${COR.cabeloL}" stroke-width="1.6" stroke-linecap="round"/>` +
    // hachimaki
    `<path d="M-11.8 -6.5 Q0 -9.5 11.8 -6.5 L12 -3 Q0 -6 -12 -3 Z" fill="${COR.faixa}" stroke="${COR.linha}" stroke-width="1.1"/>` +
    `<circle cx="0" cy="-6.1" r="1.6" fill="#fff" opacity=".9"/>`
  );
}

function cabecaLado(piscando: boolean): string {
  const olho = piscando
    ? `<path d="M3.6 1.6 Q5.6 2.8 7.6 1.6" fill="none" stroke="${COR.linha}" stroke-width="1.4" stroke-linecap="round"/>`
    : `<ellipse cx="5.8" cy="1.3" rx="1.7" ry="3.2" fill="#fff" stroke="${COR.linha}" stroke-width=".6"/>` +
      `<ellipse cx="6.3" cy="1.8" rx="1.25" ry="2.6" fill="${COR.olho}"/>` +
      `<circle cx="5.9" cy=".5" r=".7" fill="#fff"/>` +
      `<path d="M3.6 -1.6 Q6 -3 8.2 -1" fill="none" stroke="${COR.linha}" stroke-width="1.4" stroke-linecap="round"/>`;
  return (
    // rosto de perfil
    `<path d="M-8 -6 Q-6 -12 2 -11.5 Q9.5 -10.5 10 -3 L10.4 1 L12.4 3.6 L10.3 4.6 Q10 9.5 6.5 12 Q3 14 -1 12.4 Q-5 10.5 -7 5 Z" fill="${COR.pele}" stroke="${COR.linha}" stroke-width="1.4" stroke-linejoin="round"/>` +
    `<path d="M-6.5 5 Q-3 11 2 12.6 Q-2 13.5 -5 10 Z" fill="${COR.peleS}" opacity=".7"/>` +
    olho +
    `<path d="M4 -4.4 L8.4 -4" stroke="${COR.cabelo}" stroke-width="1.1" stroke-linecap="round"/>` +
    `<ellipse cx="5" cy="6" rx="1.8" ry=".9" fill="#ff8f8f" opacity=".45"/>` +
    `<path d="M7.6 8.6 L9.4 8.4" stroke="${COR.linha}" stroke-width="1" stroke-linecap="round"/>` +
    // orelha
    `<path d="M-2.6 -.5 Q-5.6 -1 -5.4 2.6 Q-5 5.6 -2 4.6 Z" fill="${COR.pele}" stroke="${COR.linha}" stroke-width="1"/>` +
    // cabelo: costas pontudas + franja
    `<path d="M-1 -2 Q-2 4 -3.5 7 L-9 10 L-10.5 5.5 L-15.5 4 L-12.5 -.5 L-16.5 -5 L-11.5 -8 L-12.5 -13 L-6 -12.5 L-3 -16 L2 -13 Q9 -13.5 11 -6.5 L8.5 -6.2 L7.6 -2.6 L5.5 -6 L3.5 -2.4 L1.6 -6.4 Z" fill="${COR.cabelo}" stroke="${COR.linha}" stroke-width="1.3" stroke-linejoin="round"/>` +
    `<path d="M-8 -9.5 Q-1 -13.6 6 -11.4" fill="none" stroke="${COR.cabeloL}" stroke-width="1.6" stroke-linecap="round"/>` +
    // hachimaki
    `<path d="M-10.5 -7.5 Q0 -10.5 10.6 -7.6 L10.7 -4.3 Q0 -7 -10.8 -4 Z" fill="${COR.faixa}" stroke="${COR.linha}" stroke-width="1.1"/>`
  );
}

// ── Tronco ──

type Perfil = [number, number][]; // [posição ao longo do tronco, deslocamento lateral]

const PERFIL_LADO: Perfil = [
  [0, -11], [0, 10], [21, 8], [39, 11.5], [49, 7.5], [53, 0], [50, -8], [37, -10.5], [21, -8.8],
];
const PERFIL_FRENTE: Perfil = [
  [0, -13], [0, 13], [21, 10.6], [39, 14.6], [49, 18], [53, 9], [53, -9], [49, -18], [39, -14.6], [21, -10.6],
];

function noTronco(H: P, t: number, s: number, o: number): P {
  const r = (t * Math.PI) / 180;
  const up: P = [Math.sin(r), -Math.cos(r)];
  const fr: P = [Math.cos(r), Math.sin(r)];
  return add(add(H, mul(up, s)), mul(fr, o));
}

function tronco(e: Esqueleto, pose: Pose, vista: Vista): string {
  const H = e.quadril;
  const t = pose.t;
  const perfil = vista === 'lado' ? PERFIL_LADO : PERFIL_FRENTE;
  const pts = perfil.map(([s, o]) => noTronco(H, t, s, o));
  const sombra = perfil.map(([s, o]) => noTronco(H, t, s, o * 0.78 + (vista === 'lado' ? -2 : -2.6)));
  let svg =
    `<path d="${suaveFechado(pts)}" fill="${COR.roupaS}" stroke="${COR.linha}" stroke-width="1.6" stroke-linejoin="round"/>` +
    `<path d="${suaveFechado(sombra.map((p) => add(p, [-1.2, -1.6])))}" fill="${COR.roupa}"/>`;
  // gola do quimono (V)
  if (vista === 'frente') {
    const a = noTronco(H, t, 51, -8);
    const b = noTronco(H, t, 51, 8);
    const c = noTronco(H, t, 24, 1.5);
    const d = noTronco(H, t, 30, -2.5);
    svg += `<path d="M${pt(a)}L${pt(c)}M${pt(b)}L${pt(d)}" stroke="${COR.linha}" stroke-width="1.3" stroke-linecap="round" fill="none"/>`;
    svg += `<path d="M${pt(a)}L${pt(noTronco(H, t, 44, 0))}L${pt(b)}Z" fill="${COR.pele}" stroke="${COR.linha}" stroke-width="1"/>`;
  } else {
    const a = noTronco(H, t, 50, 6);
    const c = noTronco(H, t, 22, 8);
    svg += `<path d="M${pt(a)}Q${pt(noTronco(H, t, 36, 4))} ${pt(c)}" stroke="${COR.linha}" stroke-width="1.2" fill="none"/>`;
  }
  // faixa (obi) vermelha
  const w = vista === 'lado' ? [-10.6, 9.6] : [-12.2, 12.2];
  const obi = [noTronco(H, t, 4, w[0]), noTronco(H, t, 4, w[1]), noTronco(H, t, 11, w[1] * 0.95), noTronco(H, t, 11, w[0] * 0.95)];
  svg += `<path d="M${obi.map(pt).join('L')}Z" fill="${COR.faixa}" stroke="${COR.linha}" stroke-width="1.3" stroke-linejoin="round"/>`;
  if (vista === 'frente') {
    // nó e pontas da faixa
    const k = noTronco(H, t, 7.5, 3);
    svg += `<path d="M${pt(k)}l-1.5 9 l3.4 .4Z M${pt(k)}l3 8.6 l3 -1Z" fill="${COR.faixaS}" stroke="${COR.linha}" stroke-width="1"/>`;
  }
  return svg;
}

// ── Braços, pernas, pés ──

function braco(l: Lado): string {
  return (
    cadeia([
      [l.cotovelo, l.mao, 7, 5.6, COR.pele, COR.peleS],
      [l.ombro, l.cotovelo, 11, 9.5, COR.roupa, COR.roupaS],
    ]) +
    `<circle cx="${n(l.mao[0])}" cy="${n(l.mao[1])}" r="4.3" fill="${COR.pele}" stroke="${COR.linha}" stroke-width="1.4"/>`
  );
}

function perna(l: Lado, vista: Vista): string {
  const segs: Seg[] = [
    [l.quadril, l.joelho, 15.5, 12.5, COR.calca, COR.calcaS],
    [l.joelho, l.tornozelo, 12.5, 10, COR.calca, COR.calcaS],
  ];
  if (vista === 'lado') segs.push([l.tornozelo, l.ponta, 9, 7.5, COR.tenis, COR.tenisS]);
  let svg = cadeia(segs);
  // tênis
  if (vista === 'lado') {
    svg += `<path d="M${pt(add(l.tornozelo, [-3, 4.2]))}L${pt(add(l.ponta, [3, 3.4]))}" stroke="${COR.faixa}" stroke-width="2.2" stroke-linecap="round"/>`;
  } else {
    const lado = l.ponta[0] > l.tornozelo[0] ? 1 : -1;
    const c = add(l.tornozelo, [lado * 2, 2]);
    svg += `<ellipse cx="${n(c[0])}" cy="${n(c[1])}" rx="7" ry="4.6" fill="${COR.tenis}" stroke="${COR.linha}" stroke-width="1.4"/>`;
    svg += `<path d="M${n(c[0] - 6)} ${n(c[1] + 2.6)}L${n(c[0] + 6)} ${n(c[1] + 2.6)}" stroke="${COR.faixa}" stroke-width="2" stroke-linecap="round"/>`;
  }
  return svg;
}

// ── Estado entre quadros (física das pontas da faixa e piscar) ──

export interface EstadoAnime {
  ang: number;
  vel: number;
  ultimo?: P;
  piscarAte: number;
  proximoPiscar: number;
}

export function novoEstado(): EstadoAnime {
  return { ang: 0, vel: 0, piscarAte: 0, proximoPiscar: 1.5 + Math.random() * 2 };
}

/** Atualiza a física simples (mola) das pontas da faixa e o piscar. */
export function passoEstado(st: EstadoAnime, e: Esqueleto, dt: number, agora: number) {
  const c = e.cabeca;
  if (st.ultimo && dt > 0) {
    const vx = (c[0] - st.ultimo[0]) / dt;
    const vy = (c[1] - st.ultimo[1]) / dt;
    const alvo = Math.max(-55, Math.min(55, vx * 0.35 + vy * 0.12));
    const forca = (alvo - st.ang) * 60 - st.vel * 9;
    st.vel += forca * dt;
    st.ang += st.vel * dt;
  }
  st.ultimo = c;
  if (agora > st.proximoPiscar) {
    st.piscarAte = agora + 0.13;
    st.proximoPiscar = agora + 2.2 + Math.random() * 2.5;
  }
}

function pontasFaixa(e: Esqueleto, pose: Pose, vista: Vista, st: EstadoAnime): string {
  const rot = pose.t + pose.h;
  const r = (rot * Math.PI) / 180;
  const loc = (x: number, y: number): P => [e.cabeca[0] + 1.18 * (x * Math.cos(r) - y * Math.sin(r)), e.cabeca[1] + 1.18 * (x * Math.sin(r) + y * Math.cos(r))];
  const no = vista === 'lado' ? loc(-11, -5.5) : loc(9.5, -5);
  const base = vista === 'lado' ? 62 : 35; // ângulo de repouso (convenção "para baixo")
  let svg = '';
  [0, 1].forEach((i) => {
    const a = (vista === 'lado' ? -base : base) - st.ang * (i ? 1.15 : 0.85) + (i ? 12 : -6);
    const ar = (a * Math.PI) / 180;
    const L = i ? 17 : 14;
    const meio = add(no, [Math.sin(ar) * L * 0.55, Math.cos(ar) * L * 0.55]);
    const onda = mul([Math.cos(ar), -Math.sin(ar)], Math.sin(st.ang * 0.08 + i) * 2.4);
    const fim = add(no, [Math.sin(ar) * L, Math.cos(ar) * L]);
    const ladoA = add(fim, mul([Math.cos(ar), -Math.sin(ar)], 2.6));
    const ladoB = add(fim, mul([Math.cos(ar), -Math.sin(ar)], -2.6));
    svg += `<path d="M${pt(add(no, [0, -1.6]))}Q${pt(add(meio, onda))} ${pt(ladoA)}L${pt(ladoB)}Q${pt(add(meio, mul(onda, 0.4)))} ${pt(add(no, [0, 1.6]))}Z" fill="${i ? COR.faixa : COR.faixaS}" stroke="${COR.linha}" stroke-width="1" stroke-linejoin="round"/>`;
  });
  return svg;
}

function cabeca(e: Esqueleto, pose: Pose, vista: Vista, piscando: boolean): string {
  const [x, y] = e.cabeca;
  const rot = pose.t + pose.h;
  // pescoço
  const pesc = membro(e.ombros, [x - Math.sin((rot * Math.PI) / 180) * 3, y + Math.cos((rot * Math.PI) / 180) * 3], 7.5, 7, COR.pele, COR.peleS);
  return (
    pesc +
    `<g transform="translate(${n(x)} ${n(y)}) rotate(${n(rot)}) scale(1.18)">${vista === 'lado' ? cabecaLado(piscando) : cabecaFrente(piscando)}</g>`
  );
}

/** Monta o SVG (conteúdo de um <g>) da personagem para um quadro. */
export function desenharPersonagem(e: Esqueleto, pose: Pose, vista: Vista, st: EstadoAnime, agora: number, filtroLonge: string): string {
  const piscando = agora < st.piscarAte;
  const sombraChao = `<ellipse cx="${n((e.E.tornozelo[0] + e.D.tornozelo[0]) / 2)}" cy="${CHAO - 1}" rx="34" ry="4.5" fill="#000" opacity=".13"/>`;
  if (vista === 'lado') {
    // de trás para frente: braço e perna de trás (escurecidos), tronco, perna e braço da frente, cabeça
    return (
      sombraChao +
      pontasFaixa(e, pose, vista, st) +
      `<g filter="url(#${filtroLonge})">${braco(e.E)}${perna(e.E, vista)}</g>` +
      perna(e.D, vista) +
      tronco(e, pose, vista) +
      cabeca(e, pose, vista, piscando) +
      braco(e.D)
    );
  }
  return (
    sombraChao +
    pontasFaixa(e, pose, vista, st) +
    perna(e.E, vista) +
    perna(e.D, vista) +
    tronco(e, pose, vista) +
    cabeca(e, pose, vista, piscando) +
    braco(e.E) +
    braco(e.D)
  );
}
