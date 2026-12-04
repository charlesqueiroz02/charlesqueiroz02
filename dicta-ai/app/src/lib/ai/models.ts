/**
 * Catálogo de modelos do Gemini e escolha da ordem em que são tentados.
 * Lembra o último modelo que funcionou e os que não existem para a chave do usuário.
 */
import { AI_CONFIG } from './config';

const LAST_GOOD_MODEL_KEY = 'dicta_last_good_model';
const UNAVAILABLE = new RegExp(AI_CONFIG.unavailableErrorPattern, 'i');
const UNAVAILABLE_KEY = 'dicta_unavailable_models';

/**
 * Fila automática: Flash-Lite primeiro (mais barato e rápido), depois Flash.
 * Os modelos 2.5 deixaram de ser liberados para chaves novas (erro "no longer
 * available to new users"), por isso saíram da lista.
 * A lista está em shared/ai-config.json (a mesma usada pelo teclado Android).
 */
export const AUTO_MODELS: string[] = AI_CONFIG.autoModels;

export const MODEL_OPTIONS = [
  { id: 'auto', label: 'Automático (recomendado)' },
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite (rápido e econômico)' },
  { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash (mais caprichado)' },
  { id: 'gemini-flash-lite-latest', label: 'Flash-Lite (sempre o mais recente)' },
  { id: 'gemini-flash-latest', label: 'Flash (sempre o mais recente)' },
];

/** Modelos antigos (1.x/2.x) que o Google não libera mais para chaves novas */
const RETIRED = new RegExp(AI_CONFIG.retiredModelPattern);
export const isRetiredModel = (id: string) => RETIRED.test(id);

/** Modelo salvo nas Preferências que não existe mais vira "auto" */
export function normalizeModelSetting(id: unknown): string {
  if (typeof id !== 'string' || !id || isRetiredModel(id)) return 'auto';
  return id;
}

/** Identifica a chave sem guardá-la: a lista de modelos indisponíveis vale só para ela */
function keyTag(apiKey: string): string {
  let h = 0;
  for (let i = 0; i < apiKey.length; i++) h = (h * 31 + apiKey.charCodeAt(i)) | 0;
  return String(h);
}

function readUnavailable(apiKey: string): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(UNAVAILABLE_KEY) || 'null');
    return v && v.key === keyTag(apiKey) && Array.isArray(v.models) ? v.models : [];
  } catch {
    return [];
  }
}

export function markUnavailable(apiKey: string, model: string) {
  try {
    const models = [...new Set([...readUnavailable(apiKey), model])];
    localStorage.setItem(UNAVAILABLE_KEY, JSON.stringify({ key: keyTag(apiKey), models }));
  } catch {}
}

/** Resposta da API dizendo que o modelo não existe / não está liberado para esta chave */
export function isModelUnavailable(status: number, msg: string): boolean {
  if (status === 404) return true;
  if (status !== 400 && status !== 403) return false;
  if (/api key/i.test(msg) && !/model/i.test(msg)) return false;
  return UNAVAILABLE.test(msg);
}

export function modelQueue(preferred?: string, apiKey = ''): string[] {
  const pref = normalizeModelSetting(preferred);
  let last: string | null = null;
  try {
    last = localStorage.getItem(LAST_GOOD_MODEL_KEY);
  } catch {}
  if (last && isRetiredModel(last)) last = null;
  const first = pref !== 'auto' ? pref : last;
  const queue = first ? [first, ...AUTO_MODELS.filter((m) => m !== first)] : [...AUTO_MODELS];
  const skip = apiKey ? readUnavailable(apiKey) : [];
  const usable = queue.filter((m) => !skip.includes(m));
  // Se tudo foi marcado indisponível (ex.: Google liberou de novo), tenta a lista inteira
  return usable.length ? usable : queue;
}

/** Último modelo que respondeu (mostrado no teste da chave) */
export function getLastGoodModel(): string | null {
  try {
    return localStorage.getItem(LAST_GOOD_MODEL_KEY);
  } catch {
    return null;
  }
}

export function setLastGoodModel(model: string) {
  try {
    localStorage.setItem(LAST_GOOD_MODEL_KEY, model);
  } catch {}
}
