import { describe, expect, it } from 'vitest';
import { ANIMACOES } from '../data/animacoes';
import { MAPA_EXERCICIOS } from '../data/exercicios';
import { CHAO, esqueleto, poseEm } from './boneco';

describe('animações', () => {
  it('só existem para exercícios cadastrados', () => {
    for (const id of Object.keys(ANIMACOES)) expect(MAPA_EXERCICIOS[id], id).toBeDefined();
  });

  it('mantêm os pés no chão e o boneco dentro do quadro em todo o ciclo', () => {
    for (const [id, a] of Object.entries(ANIMACOES)) {
      for (let i = 0; i < 40; i++) {
        const e = esqueleto(poseEm(a, i / 40), a.vista);
        const pts = [e.cabeca, ...Object.values(e.E), ...Object.values(e.D)];
        const baixo = Math.max(...pts.map((p) => p[1]));
        expect(baixo, id).toBeCloseTo(CHAO - 4, 5);
        for (const [x, y] of pts) {
          expect(x, id).toBeGreaterThan(5);
          expect(x, id).toBeLessThan(195);
          expect(y, id).toBeGreaterThan(-2); // o SVG tem 10 de margem em cima (viewBox -10)
        }
      }
    }
  });

  it('é contínua (sem saltos entre momentos próximos)', () => {
    for (const a of Object.values(ANIMACOES)) {
      for (let i = 0; i < 100; i++) {
        const p = poseEm(a, i / 100);
        const q = poseEm(a, (i + 1) / 100);
        for (const k of Object.keys(p) as (keyof typeof p)[]) expect(Math.abs(p[k] - q[k])).toBeLessThan(25);
      }
    }
  });
});
