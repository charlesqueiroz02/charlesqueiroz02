import type { Content, Part } from '@google/genai';
import { TOOLS, TOOL_BY_NAME } from '../src/lib/assistantTools.js';

/**
 * Validação da conversa do assistente. O histórico fica no aparelho e volta inteiro a cada
 * mensagem (o servidor não guarda nada); por isso tudo é conferido e cortado aqui:
 * só papéis, campos e ferramentas conhecidos, com tamanho limitado.
 */

export const MAX_HISTORY = 80;
const MAX_TOTAL = 250_000;

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const size = (v: unknown) => JSON.stringify(v ?? null).length;

function cleanPart(p: unknown): Part | null {
  if (!isObj(p)) return null;
  const out: Part = {};
  // A assinatura do raciocínio precisa voltar intacta (exigência do Gemini 3 nas chamadas de função)
  if (typeof p.thoughtSignature === 'string' && p.thoughtSignature.length <= 50_000) out.thoughtSignature = p.thoughtSignature;
  if (typeof p.text === 'string') {
    out.text = p.text.slice(0, 6000);
    if (p.thought === true) out.thought = true;
    return out;
  }
  if (isObj(p.functionCall)) {
    const { name, args, id } = p.functionCall;
    if (typeof name !== 'string' || !TOOL_BY_NAME.has(name)) return null;
    const a = isObj(args) ? args : {};
    if (size(a) > 4000) return null;
    out.functionCall = { name, args: a, ...(typeof id === 'string' ? { id: id.slice(0, 100) } : {}) };
    return out;
  }
  if (isObj(p.functionResponse)) {
    const { name, response, id } = p.functionResponse;
    if (typeof name !== 'string' || !TOOL_BY_NAME.has(name) || !isObj(response) || size(response) > 40_000) return null;
    out.functionResponse = { name, response, ...(typeof id === 'string' ? { id: id.slice(0, 100) } : {}) };
    return out;
  }
  return null;
}

/** Devolve a conversa limpa, ou uma mensagem de erro. */
export function cleanContents(raw: unknown): { contents?: Content[]; error?: string } {
  if (!Array.isArray(raw) || !raw.length) return { error: 'Conversa vazia.' };
  if (raw.length > MAX_HISTORY) return { error: 'Conversa longa demais. Comece uma nova conversa.' };
  if (size(raw) > MAX_TOTAL) return { error: 'Conversa longa demais. Comece uma nova conversa.' };
  const contents: Content[] = [];
  for (const c of raw) {
    if (!isObj(c) || (c.role !== 'user' && c.role !== 'model') || !Array.isArray(c.parts)) return { error: 'Conversa inválida.' };
    const parts = c.parts.slice(0, 20).map(cleanPart).filter((p): p is Part => !!p);
    if (parts.length) contents.push({ role: c.role, parts });
  }
  if (!contents.length || contents[contents.length - 1].role !== 'user') return { error: 'Conversa inválida.' };
  return { contents };
}

/** Só o que o aparelho precisa da resposta do modelo. */
export function cleanModelParts(parts: unknown): Part[] {
  return Array.isArray(parts) ? parts.map(cleanPart).filter((p): p is Part => !!p) : [];
}

export const FUNCTION_DECLARATIONS = TOOLS.map(t => ({ name: t.name, description: t.description, parametersJsonSchema: t.parameters }));
