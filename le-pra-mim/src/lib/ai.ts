/**
 * Resumo com IA (opcional). Usa a chave gratuita do Gemini da própria pessoa, salva só no
 * aparelho. Só o TEXTO vai para a IA — nunca a foto — e CPF, CNPJ e números de cartão são
 * mascarados antes do envio.
 */
import { DOC_TYPES, type DocType } from './classify';
import { maskSensitive } from './extract';
import type { Summary } from './summary';

const API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
/** Flash-Lite primeiro (rápido e barato), depois Flash. Mesma fila do Dicta AI. */
export const AI_MODELS = ['gemini-3.5-flash-lite', 'gemini-flash-lite-latest', 'gemini-3.8-flash', 'gemini-flash-latest'];
const MAX_CHARS = 30_000;
const TIMEOUT_MS = 40_000;

export const PROMPT = `Você ajuda pessoas idosas, com baixa visão ou dislexia a entender documentos do dia a dia no Brasil.
Leia o texto extraído por OCR (pode ter erros de leitura) e responda SOMENTE com JSON:
{"tipo": um de [${Object.keys(DOC_TYPES).join(', ')}],
 "resumo": [2 a 3 frases curtas, em português simples, com o essencial: o que é, valores, datas, prazos e o que a pessoa precisa fazer],
 "destaques": [até 4 objetos {"rotulo": "...", "valor": "..."} com valores, vencimentos, prazos ou doses],
 "alertas": [riscos reais: prazo vencido ou próximo, juros, sinais de golpe (pedido de senha, urgência, Pix para pessoa física), contraindicações, prazo para recurso]}
Regras: nunca invente dados que não estão no texto; se algo estiver ilegível ou ambíguo, diga isso; não dê diagnóstico médico nem conselho jurídico; escreva números como "R$ 187,50" e datas como "15/12/2026"; frases de no máximo 25 palavras.`;

export class AiError extends Error {}

function parse(raw: string, fallbackType: DocType): Summary {
  const json = JSON.parse(raw.replace(/^```(?:json)?\s*|\s*```$/g, ''));
  const type: DocType = json.tipo in DOC_TYPES ? json.tipo : fallbackType;
  const strings = (v: unknown) => (Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string' && !!s.trim()) : []);
  const sentences = strings(json.resumo).slice(0, 4);
  if (!sentences.length) throw new AiError('A IA não devolveu um resumo.');
  const highlights = (Array.isArray(json.destaques) ? json.destaques : [])
    .filter((h: any) => h && typeof h.rotulo === 'string' && typeof h.valor === 'string')
    .slice(0, 4)
    .map((h: any) => ({ label: h.rotulo, value: h.valor }));
  return { type, confidence: 'alta', sentences, highlights, warnings: strings(json.alertas).slice(0, 4), source: 'ia' };
}

export async function summarizeWithAi(text: string, apiKey: string, fallbackType: DocType): Promise<Summary> {
  if (!apiKey) throw new AiError('Cadastre sua chave do Gemini em Ajustes para usar o resumo com IA.');
  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: PROMPT }] },
    contents: [{ role: 'user', parts: [{ text: maskSensitive(text).slice(0, MAX_CHARS) }] }],
    generationConfig: { temperature: 0.2, responseMimeType: 'application/json' },
  });
  let lastError = 'Não foi possível falar com a IA. Verifique a internet.';
  for (const model of AI_MODELS) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    try {
      const resp = await fetch(`${API_BASE}/${model}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body,
        signal: ctrl.signal,
      });
      if (resp.ok) {
        const data = await resp.json();
        const out = (data?.candidates?.[0]?.content?.parts ?? []).map((p: any) => p.text ?? '').join('');
        return parse(out, fallbackType);
      }
      const msg = (await resp.json().catch(() => null))?.error?.message ?? '';
      if (resp.status === 400 && /api key/i.test(msg)) throw new AiError('A chave do Gemini não é válida. Confira em Ajustes.');
      if (resp.status === 403) throw new AiError('A chave do Gemini não tem permissão. Confira em Ajustes.');
      if (resp.status === 429) lastError = 'Limite gratuito da IA atingido. Tente de novo em alguns minutos.';
      else if (resp.status === 404) continue; // modelo não liberado para esta chave: tenta o próximo
      else lastError = `A IA respondeu com erro (${resp.status}). Tente de novo.`;
    } catch (e) {
      if (e instanceof AiError) throw e;
      if (e instanceof SyntaxError) lastError = 'A IA devolveu uma resposta inválida. Tente de novo.';
      else if ((e as Error).name === 'AbortError') lastError = 'A IA demorou demais para responder.';
    } finally {
      clearTimeout(timer);
    }
  }
  throw new AiError(lastError);
}
