/**
 * Chamada à API Gemini direto do aparelho (sem servidor), com a chave do usuário.
 * Tenta os modelos na ordem de models.ts, com limite de tentativas e de tempo,
 * e devolve sempre um erro em português.
 */
import { getLastGoodModel, isModelUnavailable, markUnavailable, modelQueue, setLastGoodModel } from './models';
import { SYSTEM_PROMPT } from './prompts';

const API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

export class GeminiError extends Error {
  fatal: boolean;
  constructor(msg: string, fatal = false) {
    super(msg);
    this.fatal = fatal;
  }
}

export interface CallOpts {
  apiKey: string;
  model?: string; // 'auto' ou id
  parts: any[];
  json?: boolean;
}

/**
 * Limites para o usuário não esperar minutos em caso de falha: no máximo 3
 * modelos que respondam de fato (modelo inexistente não conta), 45 s cada e
 * 120 s no total.
 */
export const MAX_ATTEMPTS = 3;
export const PER_MODEL_TIMEOUT_MS = 45_000;
export const TOTAL_BUDGET_MS = 120_000;
/** Se o Google pedir para esperar até isso em um 429, esperamos e tentamos de novo */
const MAX_RETRY_WAIT_MS = 10_000;

/** Quanto maior, mais útil para o usuário: é esse erro que aparece no fim */
const PRIORITY = { unavailable: 1, empty: 2, busy: 3, timeout: 4, unknown: 4, rateLimit: 5 } as const;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function retryDelayMs(body: any): number | null {
  const details = Array.isArray(body?.error?.details) ? body.error.details : [];
  for (const d of details) {
    const m = typeof d?.retryDelay === 'string' && d.retryDelay.match(/^(\d+(?:\.\d+)?)s$/);
    if (m) return Math.ceil(parseFloat(m[1]) * 1000);
  }
  return null;
}

export async function callGemini({ apiKey, model, parts, json = true }: CallOpts): Promise<string> {
  if (!apiKey) throw new GeminiError('Configure sua chave gratuita do Gemini em Preferências para usar a IA.', true);
  let best: { err: GeminiError; rank: number } | null = null;
  const keep = (err: GeminiError, rank: number) => {
    if (!best || rank >= best.rank) best = { err, rank };
  };
  const deadline = Date.now() + TOTAL_BUDGET_MS;
  let attempts = 0;

  for (const m of modelQueue(model, apiKey)) {
    if (attempts >= MAX_ATTEMPTS) break;
    let retried429 = false;
    // laço curto: só repete o mesmo modelo uma vez, quando o Google pede espera curta
    for (;;) {
      const remaining = deadline - Date.now();
      if (remaining <= 0) break;
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), Math.min(PER_MODEL_TIMEOUT_MS, remaining));
      try {
        const resp = await fetch(`${API_BASE}/${m}:generateContent`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
            contents: [{ role: 'user', parts }],
            generationConfig: { temperature: 0.3, ...(json ? { responseMimeType: 'application/json' } : {}) },
          }),
          signal: ctrl.signal,
        });
        clearTimeout(timer);

        if (resp.ok) {
          attempts++;
          const data = await resp.json();
          const text = (data?.candidates?.[0]?.content?.parts || [])
            .map((p: any) => p.text || '')
            .join('')
            .trim();
          if (!text) {
            keep(new GeminiError('A IA não retornou texto. Tente falar novamente.'), PRIORITY.empty);
            break;
          }
          setLastGoodModel(m);
          return text;
        }

        const body = await resp.json().catch(() => null);
        const msg: string = body?.error?.message || `HTTP ${resp.status}`;

        if (isModelUnavailable(resp.status, msg)) {
          // não gasta tentativa: o modelo simplesmente não existe para esta chave
          console.warn(`Modelo ${m} indisponível:`, msg);
          markUnavailable(apiKey, m);
          keep(new GeminiError('Nenhum modelo de IA disponível para a sua chave. Escolha "Automático" em Preferências › Modelo de IA.'), PRIORITY.unavailable);
          break;
        }
        attempts++;
        if (resp.status === 400 && /api key/i.test(msg)) {
          throw new GeminiError('Chave do Gemini inválida. Confira em Preferências › Chave da IA.', true);
        }
        if (resp.status === 401 || resp.status === 403) {
          throw new GeminiError('Chave sem permissão para a API Gemini. Gere uma nova em aistudio.google.com/apikey.', true);
        }
        if (resp.status === 429) {
          const wait = retryDelayMs(body);
          if (!retried429 && wait !== null && wait <= MAX_RETRY_WAIT_MS && Date.now() + wait < deadline) {
            retried429 = true;
            await sleep(wait);
            continue;
          }
          keep(new GeminiError('Limite gratuito do Gemini atingido no momento. Aguarde 1 minuto e tente de novo.'), PRIORITY.rateLimit);
        } else if (resp.status >= 500) {
          keep(new GeminiError('Servidores da IA ocupados. Tente novamente em instantes.'), PRIORITY.busy);
        } else {
          // Mensagem da API em inglês fica só no console; na tela, texto em português
          console.warn(`Gemini ${m} HTTP ${resp.status}:`, msg);
          keep(new GeminiError(`A IA recusou o pedido (código ${resp.status}). Tente de novo ou troque o modelo em Preferências.`), PRIORITY.unknown);
        }
        break;
      } catch (err: any) {
        clearTimeout(timer);
        if (err instanceof GeminiError && err.fatal) throw err;
        if (err?.name === 'AbortError') {
          attempts++;
          keep(new GeminiError('A IA demorou demais para responder. Verifique sua internet.'), PRIORITY.timeout);
          break;
        }
        if (err instanceof TypeError) {
          throw new GeminiError('Sem conexão com a internet. Verifique o Wi-Fi ou dados móveis.');
        }
        attempts++;
        console.warn('Falha ao chamar a IA:', err);
        keep(new GeminiError('Falha inesperada ao falar com a IA. Tente de novo.'), PRIORITY.unknown);
        break;
      }
    }
  }
  throw (best as { err: GeminiError } | null)?.err || new GeminiError('Nenhum modelo de IA disponível.');
}

/** Teste rápido da chave */
export async function testApiKey(apiKey: string, model?: string): Promise<string> {
  await callGemini({ apiKey, model, parts: [{ text: 'Reply with the single word: OK' }], json: false });
  return getLastGoodModel() || 'ok';
}
