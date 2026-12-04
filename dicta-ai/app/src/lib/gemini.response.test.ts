import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyVoiceCommand, applyVoiceCommandAudio, refineText, transcribeAudio } from './gemini';

// Respostas da IA fora do formato pedido não podem quebrar a tela (revisão de código)
const ctx = { apiKey: 'k', mode: 'casual' as const, formality: 3, brevity: 3, language: 'pt-BR', dictionary: [] };

function replyWith(text: string) {
  vi.stubGlobal('fetch', vi.fn(() =>
    Promise.resolve(new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }), { status: 200 }))
  ));
}

beforeEach(() => {
  const store = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  };
});
afterEach(() => {
  vi.unstubAllGlobals();
  delete (globalThis as any).localStorage;
});

describe('resposta da IA é normalizada', () => {
  it('lista de vícios como texto vira lista', async () => {
    replyWith(JSON.stringify({ rawTranscript: 'né oi', refinedText: 'Oi.', fillerWordsRemoved: 'né, tipo' }));
    const r = await transcribeAudio('AAA', 'audio/wav', ctx);
    expect(r.fillerWordsRemoved).toEqual(['né', 'tipo']);
  });

  it('campos com tipo errado viram texto vazio ou lista vazia', async () => {
    replyWith(JSON.stringify({ rawTranscript: 42, refinedText: null, detectedLanguage: ['pt'], fillerWordsRemoved: [1, 'né', null] }));
    const r = await transcribeAudio('AAA', 'audio/wav', ctx);
    expect(r).toEqual({ rawTranscript: '', refinedText: '', detectedLanguage: 'auto', fillerWordsRemoved: ['né'] });
  });

  it('JSON que não é objeto é tratado como texto puro', async () => {
    replyWith('"apenas uma frase"');
    const r = await refineText('x', ctx);
    expect(r).toEqual({ refinedText: '"apenas uma frase"', fillerWordsRemoved: [], detectedLanguage: undefined });
  });

  it('refino com texto refinado inválido devolve vazio (o app mantém o original)', async () => {
    replyWith(JSON.stringify({ refinedText: { a: 1 }, fillerWordsRemoved: 'x' }));
    const r = await refineText('oi', ctx);
    expect(r.refinedText).toBe('');
    expect(r.fillerWordsRemoved).toEqual(['x']);
  });

  it('comandos devolvem sempre texto', async () => {
    replyWith(JSON.stringify({ updatedText: 7 }));
    await expect(applyVoiceCommand('a', 'b', ctx)).resolves.toBe('');
    replyWith(JSON.stringify({ command: ['x'], updatedText: 'Novo.' }));
    await expect(applyVoiceCommandAudio('a', 'AAA', 'audio/wav', ctx)).resolves.toEqual({ command: '', updatedText: 'Novo.' });
  });

  it('não pede mais o resumo que nenhuma tela usa', async () => {
    replyWith(JSON.stringify({ refinedText: 'ok' }));
    await transcribeAudio('AAA', 'audio/wav', ctx);
    const body = JSON.parse((fetch as any).mock.calls[0][1].body);
    expect(JSON.stringify(body)).not.toContain('summary');
  });
});
