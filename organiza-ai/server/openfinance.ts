import type { Express, Request, Response } from 'express';
import {
  CLIENT_USER_ID_RE,
  ITEM_ID_RE,
  mapPluggyTransactions,
  type PluggyAccount,
  type PluggyTransaction,
} from '../src/lib/openfinance.js';
import { isIsoDate } from '../src/lib/transactions.js';
import { rateLimit } from './security.js';

/**
 * Open Finance pela Pluggy (https://pluggy.ai).
 *
 * Fluxo:
 *  1. O navegador pede um "connect token" (vale 30 min e só serve para abrir o widget).
 *  2. O widget da Pluggy (iframe em connect.pluggy.ai) leva a pessoa ao banco, que pede o consentimento.
 *  3. O widget devolve o id da conexão (item). O app guarda só esse id, no aparelho.
 *  4. "Sincronizar" chama /api/openfinance/sync, que lê contas e lançamentos e devolve tudo convertido.
 *
 * Segurança:
 *  - PLUGGY_CLIENT_ID / PLUGGY_CLIENT_SECRET ficam só no servidor.
 *  - Cada aparelho tem um identificador aleatório (clientUserId). Ele é gravado na conexão
 *    quando ela é criada e conferido em toda leitura: sem ele, o id da conexão sozinho não abre nada.
 *  - Nada é guardado no servidor. As respostas não são cacheadas (Cache-Control: no-store).
 */

const BASE = 'https://api.pluggy.ai';
/** Valor da variável sem espaços nem aspas (é comum colar "valor" com as aspas do .env.example). */
export const envValue = (v: string | undefined) => String(v ?? '').trim().replace(/^(['"])(.*)\1$/s, '$2').trim();
const clientId = envValue(process.env.PLUGGY_CLIENT_ID);
const clientSecret = envValue(process.env.PLUGGY_CLIENT_SECRET);
export const openFinanceEnabled = !!(clientId && clientSecret);
/** Mostra os bancos de teste da Pluggy ("Pluggy Bank"). Útil enquanto a conta está em modo de teste. */
export const openFinanceSandbox = /^(1|true|sim|yes|verdadeiro)$/i.test(envValue(process.env.PLUGGY_INCLUDE_SANDBOX));

class PluggyError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

let cachedKey: { value: string; until: number } | null = null;
let lastAuthError: { status: number; message: string } | null = null;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Diz se cada variável parece certa, sem revelar o valor. */
function envShape() {
  const sandboxRaw = envValue(process.env.PLUGGY_INCLUDE_SANDBOX);
  return {
    clientIdFormatoUuid: UUID_RE.test(clientId),
    clientIdTamanho: clientId.length,
    clientSecretFormatoUuid: UUID_RE.test(clientSecret),
    clientSecretTamanho: clientSecret.length,
    idIgualSegredo: !!clientId && clientId === clientSecret,
    sandboxPreenchido: sandboxRaw.length > 0,
    sandboxReconhecido: openFinanceSandbox,
    sandboxTamanho: sandboxRaw.length,
  };
}

/** A chave de API da Pluggy vale 2 h; renovamos com folga. */
async function apiKey(): Promise<string> {
  if (cachedKey && cachedKey.until > Date.now()) return cachedKey.value;
  const res = await fetch(`${BASE}/auth`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ clientId, clientSecret, nonExpiring: false }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    // A mensagem da Pluggy não contém as credenciais; só o motivo da recusa
    const body = (await res.json().catch(() => ({}))) as { message?: string; code?: number };
    lastAuthError = { status: res.status, message: String(body?.message ?? '').slice(0, 160) };
    console.log(`Pluggy recusou /auth: HTTP ${res.status} ${lastAuthError.message}`);
    throw new PluggyError(res.status === 401 || res.status === 403 ? 502 : 503, 'Credenciais da Pluggy recusadas. Confira PLUGGY_CLIENT_ID e PLUGGY_CLIENT_SECRET.');
  }
  lastAuthError = null;
  const data = (await res.json()) as { apiKey?: string };
  if (!data.apiKey) throw new PluggyError(503, 'A Pluggy não devolveu a chave de acesso.');
  cachedKey = { value: data.apiKey, until: Date.now() + 100 * 60_000 };
  return data.apiKey;
}

async function pluggy<T>(path: string, init: { method?: string; body?: unknown } = {}, retry = true): Promise<T> {
  const res = await fetch(`${BASE}/${path}`, {
    method: init.method ?? 'GET',
    headers: { 'X-API-KEY': await apiKey(), ...(init.body ? { 'content-type': 'application/json' } : {}) },
    body: init.body ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(15_000),
  });
  if (res.status === 401 && retry) {
    cachedKey = null;
    return pluggy<T>(path, init, false);
  }
  if (res.status === 404) throw new PluggyError(404, 'Conexão não encontrada. Ela pode ter sido removida; conecte o banco de novo.');
  if (res.status === 429) throw new PluggyError(429, 'A Pluggy pediu para esperar um pouco. Tente de novo em alguns minutos.');
  if (!res.ok) throw new PluggyError(502, `A Pluggy respondeu com erro (${res.status}). Tente de novo mais tarde.`);
  return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
}

interface PluggyItem {
  id: string;
  clientUserId?: string | null;
  status?: string;
  executionStatus?: string;
  lastUpdatedAt?: string | null;
  connector?: { name?: string; imageUrl?: string; primaryColor?: string };
}

const publicItem = (i: PluggyItem) => ({
  id: i.id,
  institution: (i.connector?.name ?? 'Banco').slice(0, 40),
  status: i.status ?? '',
  executionStatus: i.executionStatus ?? '',
  lastUpdatedAt: i.lastUpdatedAt ?? null,
});

/** Confere se a conexão foi criada por este aparelho. */
async function ownedItem(itemId: unknown, clientUserId: unknown): Promise<PluggyItem> {
  if (typeof clientUserId !== 'string' || !CLIENT_USER_ID_RE.test(clientUserId)) throw new PluggyError(400, 'Identificador do aparelho inválido.');
  if (typeof itemId !== 'string' || !ITEM_ID_RE.test(itemId)) throw new PluggyError(400, 'Conexão inválida.');
  const item = await pluggy<PluggyItem>(`items/${itemId}`);
  // Mesma resposta de "não existe" para não revelar conexões de outras pessoas.
  if (item.clientUserId !== clientUserId) throw new PluggyError(404, 'Conexão não encontrada. Ela pode ter sido removida; conecte o banco de novo.');
  return item;
}

function fail(res: Response, err: unknown, where: string) {
  if (err instanceof PluggyError) return res.status(err.status).json({ error: err.message });
  const timeout = err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
  console.error(`Erro em ${where}:`, err instanceof Error ? err.message : err);
  return res.status(timeout ? 504 : 502).json({ error: timeout ? 'A Pluggy demorou para responder. Tente de novo.' : 'Não foi possível falar com a Pluggy agora.' });
}

const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

export function registerOpenFinance(app: Express) {
  app.use('/api/openfinance', rateLimit({ windowMs: 10 * 60_000, max: 30, message: 'Muitas solicitações ao Open Finance. Aguarde alguns minutos.' }));
  app.use('/api/openfinance', (_req, res, next) => {
    if (!openFinanceEnabled) return res.status(503).json({ error: 'O Open Finance ainda não foi configurado neste servidor (faltam PLUGGY_CLIENT_ID e PLUGGY_CLIENT_SECRET).' });
    next();
  });

  /** Confere se a Pluggy aceita as credenciais do servidor (não devolve nenhuma delas). */
  app.get('/api/openfinance/check', async (_req: Request, res: Response) => {
    try {
      await apiKey();
      res.json({ ok: true, sandbox: openFinanceSandbox, variaveis: envShape() });
    } catch (err) {
      res.status(err instanceof PluggyError ? err.status : 502).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Falha ao falar com a Pluggy.',
        pluggy: lastAuthError,
        variaveis: envShape(),
      });
    }
  });

  /** Token de curta duração para abrir o widget. Com itemId, abre no modo "atualizar/reautorizar". */
  app.post('/api/openfinance/token', async (req: Request, res: Response) => {
    try {
      const { clientUserId, itemId } = req.body ?? {};
      if (typeof clientUserId !== 'string' || !CLIENT_USER_ID_RE.test(clientUserId)) return res.status(400).json({ error: 'Identificador do aparelho inválido.' });
      if (itemId !== undefined) await ownedItem(itemId, clientUserId);
      const out = await pluggy<{ accessToken?: string }>('connect_token', {
        method: 'POST',
        body: { itemId: itemId || undefined, options: { clientUserId, avoidDuplicates: true } },
      });
      if (!out?.accessToken) return res.status(502).json({ error: 'A Pluggy não devolveu o token de conexão.' });
      res.json({ connectToken: out.accessToken, includeSandbox: openFinanceSandbox });
    } catch (err) {
      fail(res, err, '/api/openfinance/token');
    }
  });

  /** Lê contas e lançamentos de uma conexão e devolve no formato do app. */
  app.post('/api/openfinance/sync', async (req: Request, res: Response) => {
    try {
      const { clientUserId, itemId } = req.body ?? {};
      const from = isIsoDate(req.body?.from) && req.body.from >= daysAgo(400) ? req.body.from : daysAgo(90);
      const item = await ownedItem(itemId, clientUserId);
      const info = publicItem(item);
      const accounts = (await pluggy<{ results: PluggyAccount[] }>(`accounts?itemId=${item.id}`)).results ?? [];
      const txs: PluggyTransaction[] = [];
      for (const acc of accounts.slice(0, 10)) {
        for (let page = 1; page <= 20; page++) {
          const p = await pluggy<{ results: PluggyTransaction[]; totalPages: number }>(
            `transactions?accountId=${encodeURIComponent(acc.id)}&from=${from}&to=${daysAgo(-1)}&pageSize=500&page=${page}`,
          );
          txs.push(...(p.results ?? []));
          if (page >= (p.totalPages ?? 1)) break;
        }
      }
      const transactions = mapPluggyTransactions(info.institution, accounts, txs);
      res.json({
        item: info,
        accounts: accounts.length,
        from,
        transactions,
      });
    } catch (err) {
      fail(res, err, '/api/openfinance/sync');
    }
  });

  /** Situação da conexão (para mostrar "atualizando", "precisa reautorizar"…). */
  app.post('/api/openfinance/status', async (req: Request, res: Response) => {
    try {
      const item = await ownedItem(req.body?.itemId, req.body?.clientUserId);
      res.json({ item: publicItem(item) });
    } catch (err) {
      fail(res, err, '/api/openfinance/status');
    }
  });

  /** Desconecta: apaga a conexão na Pluggy, o que encerra o acesso aos dados do banco. */
  app.post('/api/openfinance/disconnect', async (req: Request, res: Response) => {
    try {
      const item = await ownedItem(req.body?.itemId, req.body?.clientUserId);
      await pluggy(`items/${item.id}`, { method: 'DELETE' });
      res.json({ ok: true });
    } catch (err) {
      if (err instanceof PluggyError && err.status === 404) return res.json({ ok: true });
      fail(res, err, '/api/openfinance/disconnect');
    }
  });
}
