/**
 * Bonequinho animado (cinemática direta 2D).
 *
 * Ângulos em graus. Convenção "para baixo": 0 = apontando para baixo, 90 = para a direita
 * da tela (para frente na vista de lado), 180 = para cima.
 *
 * - t  : inclinação do tronco (+ = para frente / para a direita da tela)
 * - h  : inclinação da cabeça
 * - dx : deslocamento horizontal do quadril (para manter os pés parados)
 * - bE/bD : braço (ombro) esquerdo/direito, relativo ao tronco (0 = pendurado, 90 = à frente ou para o lado, 180 = para cima)
 * - aE/aD : cotovelo (dobra do antebraço em relação ao braço)
 * - cE/cD : coxa (0 = para baixo, + = para frente ou para fora)
 * - jE/jD : joelho (dobra; + = canela vai para trás)
 * - pE/pD : pé (vista de lado: - = calcanhar sobe)
 *
 * Na vista de frente o lado esquerdo é espelhado: valores positivos abrem para fora nos dois lados.
 * Na vista de lado, o lado E é desenhado mais claro (é o membro de trás).
 */
export type Vista = 'frente' | 'lado';

export interface Pose {
  t: number;
  h: number;
  dx: number;
  bE: number;
  aE: number;
  bD: number;
  aD: number;
  cE: number;
  jE: number;
  cD: number;
  jD: number;
  pE: number;
  pD: number;
}

export interface Quadro {
  /** Momento no ciclo, de 0 a 1. */
  em: number;
  pose: Partial<Pose>;
}

export interface Animacao {
  vista: Vista;
  /** Duração de um ciclo em segundos. */
  duracao: number;
  quadros: Quadro[];
  /** Momento do ciclo usado como imagem parada (miniaturas e movimento reduzido). */
  capa?: number;
}

const BASE: Record<Vista, Pose> = {
  lado: { t: 0, h: 0, dx: 0, bE: 4, aE: 6, bD: 4, aD: 6, cE: -2, jE: 0, cD: 2, jD: 0, pE: 0, pD: 0 },
  frente: { t: 0, h: 0, dx: 0, bE: 8, aE: 0, bD: 8, aD: 0, cE: 3, jE: 0, cD: 3, jD: 0, pE: 0, pD: 0 },
};

export const MEDIDAS = { tronco: 52, pescoco: 7, cabeca: 11, braco: 30, antebraco: 28, coxa: 38, canela: 38 };
export const CHAO = 192;
export const CENTRO = 100;

type P = [number, number];
const dir = (a: number): P => [Math.sin((a * Math.PI) / 180), Math.cos((a * Math.PI) / 180)];
const mais = (p: P, l: number, a: number): P => {
  const [s, c] = dir(a);
  return [p[0] + l * s, p[1] + l * c];
};

export interface Lado {
  ombro: P;
  cotovelo: P;
  mao: P;
  quadril: P;
  joelho: P;
  tornozelo: P;
  ponta: P;
}

export interface Esqueleto {
  cabeca: P;
  ombros: P;
  quadril: P;
  E: Lado;
  D: Lado;
}

export function esqueleto(pose: Pose, vista: Vista): Esqueleto {
  const M = MEDIDAS;
  const H: P = [pose.dx, 0];
  const S = mais(H, M.tronco, 180 - pose.t);
  const cabeca = mais(S, M.pescoco + M.cabeca, 180 - pose.t - pose.h);
  const frente = vista === 'frente';
  const perp: P = [Math.cos((pose.t * Math.PI) / 180), Math.sin((pose.t * Math.PI) / 180)];

  const lado = (s: 'E' | 'D'): Lado => {
    const k = frente && s === 'E' ? -1 : 1;
    const sw = frente ? 16 : 0;
    const hw = frente ? 9 : 0;
    const b = pose[`b${s}`];
    const a = pose[`a${s}`];
    const c = pose[`c${s}`];
    const j = pose[`j${s}`];
    const p = pose[`p${s}`];
    const ombro: P = [S[0] + k * sw * perp[0], S[1] + k * sw * perp[1]];
    const aBraco = -pose.t + k * b;
    const cotovelo = mais(ombro, M.braco, aBraco);
    const mao = mais(cotovelo, M.antebraco, aBraco + k * a);
    const quadril: P = [H[0] + k * hw, H[1]];
    const aCoxa = k * c;
    const joelho = mais(quadril, M.coxa, aCoxa);
    const tornozelo = mais(joelho, M.canela, aCoxa - k * j);
    const ponta = frente ? mais(tornozelo, 7, k * 90) : mais(tornozelo, 13, 90 + p);
    return { ombro, cotovelo, mao, quadril, joelho, tornozelo, ponta };
  };

  const E = lado('E');
  const D = lado('D');
  // Encosta no chão o ponto mais baixo dos pés
  const baixo = Math.max(E.tornozelo[1], E.ponta[1], D.tornozelo[1], D.ponta[1]);
  const oy = CHAO - 4 - baixo;
  const ox = CENTRO;
  const m = (p: P): P => [p[0] + ox, p[1] + oy];
  const ml = (l: Lado): Lado => ({
    ombro: m(l.ombro),
    cotovelo: m(l.cotovelo),
    mao: m(l.mao),
    quadril: m(l.quadril),
    joelho: m(l.joelho),
    tornozelo: m(l.tornozelo),
    ponta: m(l.ponta),
  });
  return { cabeca: m(cabeca), ombros: m(S), quadril: m(H), E: ml(E), D: ml(D) };
}

const suave = (x: number) => x * x * (3 - 2 * x);

/** Pose num momento do ciclo (0–1), com transição suave entre os quadros. */
export function poseEm(anim: Animacao, momento: number): Pose {
  const base = BASE[anim.vista];
  const qs = anim.quadros.map((q) => ({ em: q.em, pose: { ...base, ...q.pose } as Pose }));
  const x = ((momento % 1) + 1) % 1;
  let i = qs.length - 1;
  for (let k = 0; k < qs.length; k++) if (qs[k].em <= x) i = k;
  const a = qs[i];
  const b = qs[(i + 1) % qs.length];
  const fimB = b.em <= a.em ? b.em + 1 : b.em;
  const f = fimB === a.em ? 0 : suave((x - a.em) / (fimB - a.em));
  const r = {} as Pose;
  for (const chave of Object.keys(base) as (keyof Pose)[]) r[chave] = a.pose[chave] + (b.pose[chave] - a.pose[chave]) * f;
  return r;
}
