import { planChange, runReadTool, isScreen, toolKind, type ChangePlan, type StoreAction } from './assistant';
import { AI_REASON_TEXT, type AiReason } from './aiStatus';
import type { AppData } from './types';

/**
 * A conversa com o assistente, no formato do Gemini (role + parts).
 * Fica salva só neste aparelho e volta inteira ao servidor a cada mensagem.
 */

export interface Part {
  text?: string;
  thought?: boolean;
  thoughtSignature?: string;
  functionCall?: { name: string; args?: Record<string, any>; id?: string };
  functionResponse?: { name: string; response: Record<string, unknown>; id?: string };
}
export interface Content {
  role: 'user' | 'model';
  parts: Part[];
}

/** Alteração aguardando "Confirmar" ou "Recusar". */
export interface Pending {
  index: number;
  call: NonNullable<Part['functionCall']>;
  plan: ChangePlan;
}

/** Resposta de cada chamada de função, na ordem em que o modelo pediu. */
type Responses = (NonNullable<Part['functionResponse']> | null)[];

export interface ChatState {
  history: Content[];
  model?: string;
  /** Chamadas do último turno do modelo que ainda esperam decisão */
  pending: Pending[];
  /** Respostas já prontas para as chamadas do último turno */
  responses: Responses;
  /** Decisões tomadas (índice da chamada → confirmada?) para mostrar no histórico */
  decisions: Record<string, 'confirmado' | 'recusado' | 'erro'>;
}

export const EMPTY_CHAT: ChatState = { history: [], pending: [], responses: [], decisions: {} };

const KEY = 'organiza-ai:assistente';
const MAX_ITEMS = 60;

export function loadChat(): ChatState {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (v && Array.isArray(v.history)) return { ...EMPTY_CHAT, ...v };
  } catch { /* conversa corrompida: começa outra */ }
  return EMPTY_CHAT;
}

export function saveChat(s: ChatState) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch { /* sem espaço: a conversa só não fica salva */ }
}

/** Corta o começo da conversa sem quebrar a sequência (sempre recomeça numa mensagem de texto da pessoa). */
export function trimHistory(h: Content[]): Content[] {
  if (h.length <= MAX_ITEMS) return h;
  let start = h.length - MAX_ITEMS;
  while (start < h.length && !(h[start].role === 'user' && h[start].parts.some(p => typeof p.text === 'string'))) start++;
  return h.slice(start);
}

export const callsOf = (c: Content | undefined) => (c?.role === 'model' ? c.parts.filter(p => p.functionCall).map(p => p.functionCall!) : []);

export interface Env {
  data: AppData;
  dispatch: (a: StoreAction) => void;
  go: (screen: string) => void;
  context: () => string;
}

/** Decide o que fazer com as chamadas de função de um turno do modelo. */
export function handleCalls(calls: NonNullable<Part['functionCall']>[], env: Env): { responses: Responses; pending: Pending[] } {
  const responses: Responses = [];
  const pending: Pending[] = [];
  calls.forEach((call, index) => {
    const args = call.args ?? {};
    const base = { name: call.name, ...(call.id ? { id: call.id } : {}) };
    const kind = toolKind(call.name);
    if (kind === 'leitura') {
      responses[index] = { ...base, response: runReadTool(call.name, args, env.data) };
    } else if (kind === 'navegacao') {
      const ok = isScreen(args.tela);
      if (ok) env.go(args.tela);
      responses[index] = { ...base, response: ok ? { ok: true, aberta: args.tela } : { erro: 'Tela inválida.' } };
    } else if (kind === 'alteracao') {
      const plan = planChange(call.name, args, env.data);
      if ('error' in plan) responses[index] = { ...base, response: { erro: plan.error } };
      else {
        responses[index] = null;
        pending.push({ index, call, plan });
      }
    } else {
      responses[index] = { ...base, response: { erro: 'Ferramenta desconhecida.' } };
    }
  });
  return { responses, pending };
}

export class ChatError extends Error {
  constructor(message: string, public reason?: AiReason) {
    super(message);
  }
}

/** Uma ida ao servidor. */
export async function askModel(history: Content[], model: string | undefined, context: string): Promise<{ parts: Part[]; model: string }> {
  let res: Response;
  try {
    res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents: history, context, model }),
    });
  } catch {
    throw new ChatError('Sem conexão com o servidor. Confira a internet e tente de novo.');
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const reason = body?.aiStatus?.reason as Exclude<AiReason, 'ok'> | undefined;
    const info = reason ? AI_REASON_TEXT[reason] : null;
    throw new ChatError([body?.error, info?.title, info?.fix].filter(Boolean).join(' ') || 'O assistente não respondeu.', reason);
  }
  return { parts: body.parts as Part[], model: body.model as string };
}

/** Monta o turno da pessoa com as respostas das funções (e, se houver, o texto novo). */
export function userTurn(responses: Responses, text?: string): Content | null {
  const parts: Part[] = responses.filter((r): r is NonNullable<typeof r> => !!r).map(r => ({ functionResponse: r }));
  if (text) parts.push({ text });
  return parts.length ? { role: 'user', parts } : null;
}
