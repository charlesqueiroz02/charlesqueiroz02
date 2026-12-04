// ---------- Resposta da IA: validada uma única vez, aqui na entrada ----------
// A IA às vezes devolve campos com o tipo errado (lista como texto, número, null).
// Tudo que sai deste módulo já tem o formato certo, e as telas não precisam desconfiar.

type JsonObject = Record<string, unknown>;

/** Lê o JSON da resposta; devolve null se não for um objeto (aí o texto é usado como está) */
export function parseObject(text: string): JsonObject | null {
  try {
    const clean = text.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
    const value: unknown = JSON.parse(clean);
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as JsonObject) : null;
  } catch {
    return null;
  }
}

export const asText = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : fallback);

/** Lista de textos; aceita também "a, b" (texto separado por vírgula) */
export function asTextList(v: unknown): string[] {
  if (Array.isArray(v)) return v.filter((x): x is string => typeof x === 'string' && x.trim() !== '');
  if (typeof v === 'string') return v.split(',').map((x) => x.trim()).filter(Boolean);
  return [];
}
