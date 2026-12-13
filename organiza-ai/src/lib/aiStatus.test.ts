import { describe, expect, it } from 'vitest';
import { classifyAiError, suggestedModel } from './aiStatus';

describe('erros do Gemini', () => {
  it('sobrecarga é temporária, não erro inesperado', () => {
    expect(classifyAiError('This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later.')).toBe('ocupado');
    expect(classifyAiError('x', 503)).toBe('ocupado');
  });
  it('cota continua sendo limite', () => {
    expect(classifyAiError('Resource exhausted: quota', 429)).toBe('limite');
  });
  it('modelo aposentado indica o substituto', () => {
    const msg = 'This model models/gemini-2.5-flash is no longer available to new users. Please update your code to use models/gemini-3.5-flash-lite for the latest features and';
    expect(classifyAiError(msg, 404)).toBe('modelo');
    expect(suggestedModel(msg)).toBe('gemini-3.5-flash-lite');
  });
  it('tempo esgotado', () => {
    expect(classifyAiError('Timeout waiting for model response')).toBe('tempo');
  });
});
