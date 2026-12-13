import { CLIENT_USER_ID_RE, type OpenFinanceTx } from './openfinance';
import { markDuplicates, sanitize } from './transactions';
import type { BankConnection, CategoryRule, Transaction } from './types';

/**
 * Lado do navegador do Open Finance.
 * O identificador do aparelho fica fora do backup de propósito: quem tiver só o arquivo
 * de backup não consegue ler o banco. Em outro aparelho, basta conectar o banco de novo.
 */
const DEVICE_KEY = 'organiza-ai:openfinance-id';

export function deviceId(): string {
  let id = localStorage.getItem(DEVICE_KEY) ?? '';
  if (!CLIENT_USER_ID_RE.test(id)) {
    const bytes = crypto.getRandomValues(new Uint8Array(24));
    id = 'oa_' + Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
    localStorage.setItem(DEVICE_KEY, id);
  }
  return id;
}

async function post<T>(path: string, body: object): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/openfinance/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clientUserId: deviceId(), ...body }),
    });
  } catch {
    throw new Error('Sem conexão com o servidor. Confira a internet e tente de novo.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data?.error || 'Falha no Open Finance.'), { status: res.status });
  return data as T;
}

export interface ItemInfo {
  id: string;
  institution: string;
  status: string;
  executionStatus: string;
  lastUpdatedAt: string | null;
}

/**
 * Abre o widget da Pluggy (carregado só quando a pessoa clica: não pesa no app).
 * Com `itemId`, abre no modo de reautorizar/atualizar aquela conexão.
 */
export async function openConnectWidget(opts: { itemId?: string; theme: 'light' | 'dark' }): Promise<ItemInfo | null> {
  const { connectToken, includeSandbox } = await post<{ connectToken: string; includeSandbox: boolean }>('token', opts.itemId ? { itemId: opts.itemId } : {});
  const { PluggyConnect } = await import('pluggy-connect-sdk');
  return new Promise((resolve, reject) => {
    let done = false;
    const finish = (fn: () => void) => {
      if (done) return;
      done = true;
      fn();
    };
    const widget = new PluggyConnect({
      connectToken,
      includeSandbox,
      updateItem: opts.itemId,
      language: 'pt',
      countries: ['BR'],
      theme: opts.theme,
      onSuccess: ({ item }) =>
        finish(() =>
          resolve({
            id: item.id,
            institution: (item.connector?.name ?? 'Banco').slice(0, 40),
            status: item.status ?? '',
            executionStatus: item.executionStatus ?? '',
            lastUpdatedAt: item.lastUpdatedAt ? String(item.lastUpdatedAt) : null,
          }),
        ),
      onError: err => finish(() => reject(new Error(err?.message ? `O banco não concluiu a conexão: ${err.message}` : 'O banco não concluiu a conexão.'))),
      onClose: () => finish(() => resolve(null)),
    });
    widget.init().catch(() => finish(() => reject(new Error('Não foi possível abrir a janela do Open Finance.'))));
  });
}

export const itemStatus = (itemId: string) => post<{ item: ItemInfo }>('status', { itemId }).then(r => r.item);
export const disconnectItem = (itemId: string) => post<{ ok: true }>('disconnect', { itemId });

const daysBefore = (iso: string, n: number) => new Date(new Date(iso).getTime() - n * 86_400_000).toISOString().slice(0, 10);

/** Busca os lançamentos da conexão e devolve só os novos, já categorizados com as regras do usuário. */
export async function syncItem(conn: BankConnection, existing: Transaction[], rules: CategoryRule[]) {
  // Volta 10 dias desde a última vez: bancos às vezes lançam com data retroativa.
  const from = conn.lastSync ? daysBefore(conn.lastSync, 10) : undefined;
  const r = await post<{ item: ItemInfo; transactions: OpenFinanceTx[]; accounts: number }>('sync', { itemId: conn.itemId, from });
  return { item: r.item, accounts: r.accounts, ...prepareImport(r.transactions, existing, rules) };
}

/** Converte, tira o que já foi importado (pelo id do banco) e marca possíveis duplicados de PDF/CSV. */
export function prepareImport(incoming: OpenFinanceTx[], existing: Transaction[], rules: CategoryRule[]) {
  const seen = new Set(existing.map(t => t.externalId).filter(Boolean));
  const fresh = incoming.filter(t => !seen.has(t.externalId));
  const byAccount = new Map<string, OpenFinanceTx[]>();
  for (const t of fresh) byAccount.set(t.account, [...(byAccount.get(t.account) ?? []), t]);
  const txs: Transaction[] = [];
  for (const [account, list] of byAccount) {
    // Um por vez: sanitize() pode descartar linhas inválidas, e o id externo precisa seguir o lançamento certo
    for (const t of list) {
      const [tx] = sanitize([t], { account, source: 'openfinance', rules });
      if (tx) txs.push({ ...tx, externalId: t.externalId });
    }
  }
  // Duplicado = mesmo dia/valor/estabelecimento de um lançamento vindo de arquivo (PDF, CSV…)
  const fromFiles = existing.filter(t => t.source !== 'openfinance');
  return { txs: markDuplicates(fromFiles, txs), skipped: incoming.length - fresh.length };
}
