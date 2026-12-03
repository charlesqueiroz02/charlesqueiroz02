import { describe, expect, it } from 'vitest';
import { applyH, homography, isFullFrame, outputSize } from '../perspective';
import { chunkForSpeech, toSpeech } from '../speech';

describe('fala', () => {
  it('lê dinheiro, datas e unidades por extenso', () => {
    expect(toSpeech('Total R$ 187,50')).toBe('Total 187 reais e 50 centavos');
    expect(toSpeech('R$ 1.234,00 e R$ 1,01')).toBe('1234 reais e 1 real e 1 centavo');
    expect(toSpeech('Vence 15/12/2026')).toBe('Vence 15 de dezembro de 2026');
    expect(toSpeech('em 01/03/2027')).toBe('em primeiro de março de 2027');
    expect(toSpeech('Referência 11/2026')).toBe('Referência novembro de 2026');
    expect(toSpeech('250 kWh, 12 m³, 500 mg, 20%')).toBe('250 quilowatts-hora, 12 metros cúbicos, 500 miligramas, 20 por cento');
    expect(toSpeech('Nome..........: Ana')).toBe('Nome : Ana');
  });

  it('esconde CPF quando pedido', () => {
    expect(toSpeech('CPF 123.456.789-09', { hideDocNumbers: true })).toBe('CPF CPF com final 09');
    expect(toSpeech('CPF 123.456.789-09')).toContain('123.456.789-09');
  });

  it('corta frases longas em pedaços menores', () => {
    const long = Array.from({ length: 60 }, (_, i) => `palavra${i}`).join(' ');
    const chunks = chunkForSpeech([long], 100);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((c) => c.length <= 100)).toBe(true);
    expect(chunks.join(' ')).toBe(long);
  });
});

describe('perspectiva', () => {
  const quad = [
    { x: 100, y: 80 },
    { x: 900, y: 120 },
    { x: 950, y: 1300 },
    { x: 60, y: 1250 },
  ];

  it('homografia leva cada canto ao retângulo', () => {
    const rect = [
      { x: 0, y: 0 },
      { x: 800, y: 0 },
      { x: 800, y: 1200 },
      { x: 0, y: 1200 },
    ];
    const H = homography(quad, rect);
    quad.forEach((p, i) => {
      const q = applyH(H, p);
      expect(q.x).toBeCloseTo(rect[i].x, 6);
      expect(q.y).toBeCloseTo(rect[i].y, 6);
    });
  });

  it('tamanho de saída usa os maiores lados e respeita o limite', () => {
    expect(outputSize(quad, 10_000)).toEqual({ w: 891, h: 1181 });
    const s = outputSize(quad, 500);
    expect(Math.max(s.w, s.h)).toBe(500);
  });

  it('reconhece quando os cantos são a foto inteira', () => {
    const full = [
      { x: 0, y: 0 },
      { x: 1000, y: 0 },
      { x: 1000, y: 800 },
      { x: 0, y: 800 },
    ];
    expect(isFullFrame(full, 1000, 800)).toBe(true);
    expect(isFullFrame(quad, 1000, 1400)).toBe(false);
  });
});

describe('detecção do papel', () => {
  // fundo escuro 200x200 com um "papel" branco inclinado (losango achatado)
  function synth(): { data: Uint8ClampedArray; width: number; height: number } {
    const w = 200;
    const h = 200;
    const data = new Uint8ClampedArray(w * h * 4);
    const quad = [
      { x: 40, y: 30 },
      { x: 170, y: 45 },
      { x: 160, y: 175 },
      { x: 30, y: 160 },
    ];
    const inside = (x: number, y: number) =>
      quad.every((a, i) => {
        const b = quad[(i + 1) % 4];
        return (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x) >= 0;
      });
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const v = inside(x, y) ? 240 : 60;
        data.set([v, v, v, 255], (y * w + x) * 4);
      }
    return { data, width: w, height: h };
  }

  it('acha os 4 cantos do papel', async () => {
    const { detectPaper } = await import('../perspective');
    const c = detectPaper(synth())!;
    const expected = [
      { x: 40, y: 30 },
      { x: 170, y: 45 },
      { x: 160, y: 175 },
      { x: 30, y: 160 },
    ];
    c.forEach((p, i) => {
      expect(Math.abs(p.x - expected[i].x)).toBeLessThanOrEqual(3);
      expect(Math.abs(p.y - expected[i].y)).toBeLessThanOrEqual(3);
    });
  });

  it('desiste quando a imagem é toda igual', async () => {
    const { detectPaper } = await import('../perspective');
    const data = new Uint8ClampedArray(100 * 100 * 4).fill(200);
    expect(detectPaper({ data, width: 100, height: 100 })).toBeNull();
  });
});
