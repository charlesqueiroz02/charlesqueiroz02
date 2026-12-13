import type { CategoryId } from './categories.js';
import { normalize } from './categorize.js';
import type { RawTx } from './transactions.js';

/**
 * Open Finance via Pluggy (agregador autorizado pelo Banco Central).
 * Este arquivo é puro (sem rede): converte o que a Pluggy devolve no formato do app.
 * O servidor usa estas funções; o navegador nunca vê a chave da Pluggy.
 */

/** Campos da Pluggy que usamos (subconjunto de Account). */
export interface PluggyAccount {
  id: string;
  type: 'BANK' | 'CREDIT' | string;
  subtype?: string | null;
  name?: string | null;
  marketingName?: string | null;
  number?: string | null;
}

/** Campos da Pluggy que usamos (subconjunto de Transaction). */
export interface PluggyTransaction {
  id: string;
  accountId: string;
  date: string;
  description?: string | null;
  descriptionRaw?: string | null;
  /** DEBIT = dinheiro saindo da conta; CREDIT = dinheiro entrando. */
  type?: 'DEBIT' | 'CREDIT' | string | null;
  amount: number;
  category?: string | null;
  status?: 'PENDING' | 'POSTED' | string | null;
  creditCardMetadata?: { installmentNumber?: number | null; totalInstallments?: number | null } | null;
  merchant?: { name?: string | null; businessName?: string | null } | null;
}

/** Lançamento já no formato do app, com o nome da conta de onde veio. */
export interface OpenFinanceTx extends RawTx {
  account: string;
  /** id da transação na Pluggy, para não importar duas vezes */
  externalId: string;
}

/** Categoria da Pluggy (em inglês ou português) → categoria do app. A ordem importa: o primeiro que casar vence. */
const CATEGORY_MAP: [RegExp, CategoryId][] = [
  [/credit card payment|pagamento de (fatura|cartao)/, 'fatura'],
  [/same person transfer|mesma titularidade|entre contas/, 'transferencia'],
  [/salary|salario|payroll|remuneracao|proventos/, 'salario'],
  [/investment|investimento|aplicacao|resgate|fixed income|variable income|pension|previdencia/, 'investimentos'],
  [/interest|juros|loan|emprestimo|financing|financiamento|late payment|bank fee|tarifa|iof|overdraft|cheque especial/, 'dividas'],
  [/\btax(es)?\b|imposto|tributo|government|governo|\bfines?\b|multa/, 'impostos'],
  [/groceries|supermarket|supermercado|mercado/, 'mercado'],
  [/eating out|restaurant|restaurante|food delivery|delivery|bakery|padaria|bar\b/, 'restaurantes'],
  [/gas station|fuel|combustivel|posto|parking|estacionamento|taxi|\bride|transport|toll|pedagio|vehicle|automotive|veiculo|bicycle|airport/, 'transporte'],
  [/\brent\b|aluguel|housing|moradia|condominium|condominio|mortgage|home improvement/, 'moradia'],
  [/electricity|energia|water|agua|gas\b|internet|telecom|mobile|telefon|utilities|services? (bundle|package)/, 'contas'],
  [/health|saude|pharmacy|farmacia|drugstore|hospital|clinic|dentist|optician|laborator/, 'saude'],
  [/education|educacao|school|escola|university|faculdade|course|curso|books|livros/, 'educacao'],
  [/streaming|subscription|assinatura|digital services|software|video streaming|music/, 'assinaturas'],
  [/beauty|beleza|wellness|personal care|cuidados|hair|cabelo|cosmetic/, 'cuidados'],
  [/leisure|lazer|entertainment|entretenimento|travel|viagem|tickets|ingresso|gaming|games|gym|academia|sports|esporte|cinema|hotel|lodging|tourism/, 'lazer'],
  [/shopping|compras|clothing|roupa|electronics|eletronic|department store|marketplace|\bpets?\b|gift|presente|office supplies|houseware/, 'compras'],
  [/income|receita|cashback|refund|reembolso|estorno|bonus|dividend|rendimento/, 'renda_extra'],
];

export function mapPluggyCategory(category: string | null | undefined): CategoryId | undefined {
  if (!category) return undefined;
  const c = normalize(category);
  for (const [re, id] of CATEGORY_MAP) if (re.test(c)) return id;
  return undefined;
}

/** "Nubank · Cartão Ultravioleta" — nome curto e reconhecível da conta. */
export function accountLabel(institution: string, acc: PluggyAccount): string {
  const base = (acc.marketingName || acc.name || '').trim();
  const kind = acc.type === 'CREDIT' ? 'Cartão' : acc.subtype === 'SAVINGS_ACCOUNT' ? 'Poupança' : 'Conta';
  const tail = acc.number ? ` final ${String(acc.number).replace(/\D/g, '').slice(-4)}` : '';
  const label = base && normalize(base) !== normalize(institution) ? `${institution} · ${base}` : `${institution} · ${kind}${tail}`;
  return label.replace(/\s+/g, ' ').slice(0, 60);
}

/**
 * Converte transações da Pluggy para o app.
 * - Sinal: pela documentação, DEBIT é saída e CREDIT é entrada. Usamos o `type` e o valor absoluto,
 *   assim funciona igual para conta corrente e cartão. Sem `type`, mantém o sinal recebido
 *   (na conta) ou inverte (no cartão, onde compra vem positiva).
 * - Lançamentos pendentes (PENDING) ficam de fora: ainda podem mudar de valor ou sumir.
 */
export function mapPluggyTransactions(institution: string, accounts: PluggyAccount[], txs: PluggyTransaction[]): OpenFinanceTx[] {
  const byId = new Map(accounts.map(a => [a.id, a]));
  const out: OpenFinanceTx[] = [];
  for (const t of txs) {
    if (t.status === 'PENDING') continue;
    const acc = byId.get(t.accountId);
    if (!acc || typeof t.amount !== 'number' || !Number.isFinite(t.amount) || t.amount === 0) continue;
    const abs = Math.abs(t.amount);
    const amount = t.type === 'DEBIT' ? -abs : t.type === 'CREDIT' ? abs : acc.type === 'CREDIT' ? -t.amount : t.amount;
    const meta = t.creditCardMetadata;
    const installment = meta?.totalInstallments && meta.totalInstallments > 1 && meta.installmentNumber ? `${meta.installmentNumber}/${meta.totalInstallments}` : undefined;
    const merchant = t.merchant?.businessName || t.merchant?.name;
    out.push({
      externalId: t.id,
      date: String(t.date).slice(0, 10),
      description: (t.description || t.descriptionRaw || merchant || '').trim(),
      amount,
      category: mapPluggyCategory(t.category),
      installment,
      account: accountLabel(institution, acc),
    });
  }
  return out;
}

/** Identificador aleatório deste aparelho junto à Pluggy (não é dado pessoal). */
export const CLIENT_USER_ID_RE = /^[A-Za-z0-9_-]{24,64}$/;
/** Ids de item da Pluggy são UUIDs. */
export const ITEM_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Situação da conexão em português simples. */
export function itemStatusLabel(status: string | undefined, execution?: string): { text: string; tone: 'good' | 'warn' | 'bad' } {
  if (status === 'UPDATED') return { text: 'Atualizada', tone: 'good' };
  if (status === 'UPDATING' || status === 'MERGING') return { text: 'Atualizando no banco…', tone: 'warn' };
  if (status === 'WAITING_USER_INPUT' || status === 'WAITING_USER_ACTION') return { text: 'Banco pede uma ação sua', tone: 'warn' };
  if (status === 'LOGIN_ERROR') return { text: 'Autorização recusada ou expirada', tone: 'bad' };
  if (status === 'OUTDATED') return { text: execution === 'PARTIAL_SUCCESS' ? 'Atualizada em parte' : 'Desatualizada', tone: 'warn' };
  return { text: 'Situação desconhecida', tone: 'warn' };
}
