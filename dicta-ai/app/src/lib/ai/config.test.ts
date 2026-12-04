import { describe, expect, it } from 'vitest';
import { AI_CONFIG } from './config';
import { getModeGuideline, dictLine } from './prompts';
import { DICTATION_MODES } from '../../types';

describe('ai-config.json (compartilhado com o teclado)', () => {
  it('tem guia para todos os estilos do app e um padrão', () => {
    for (const mode of DICTATION_MODES) expect(AI_CONFIG.styles[mode], mode).toBeTypeOf('string');
    expect(AI_CONFIG.styles.default).toBeTypeOf('string');
  });

  it('só usa os marcadores que o código preenche', () => {
    for (const t of Object.values(AI_CONFIG.styles)) {
      expect(t.replace(/\{tone\}|\{length\}/g, '')).not.toMatch(/[{}]/);
    }
    expect(AI_CONFIG.dictionaryLine).toContain('{terms}');
  });

  it('preenche tom e tamanho e não deixa marcador para trás', () => {
    const g = getModeGuideline('email', 5, 1);
    expect(g).toContain('formal, executive and polished');
    expect(g).toContain('expand clearly with full details');
    expect(g).not.toMatch(/[{}]/);
    expect(dictLine(['PCP', 'Komatsu'])).toBe('User dictionary (exact spelling): PCP, Komatsu.');
    expect(dictLine([])).toBe('');
  });

  it('ata pede responsáveis e prazos (o teclado antigo não pedia)', () => {
    expect(getModeGuideline('meeting')).toContain('responsáveis e prazos');
  });

  it('lista de modelos não tem modelos aposentados', () => {
    expect(AI_CONFIG.autoModels.length).toBeGreaterThan(0);
    for (const m of AI_CONFIG.autoModels) expect(m).not.toMatch(new RegExp(AI_CONFIG.retiredModelPattern));
  });
});
