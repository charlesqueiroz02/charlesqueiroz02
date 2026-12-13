import { CATEGORY_IDS, isCategoryId, type CategoryId } from './categories.js';
import { applyRules, guessCategory, merchantKey } from './categorize.js';
import { round2, uid } from './format.js';
import type { CategoryRule, Transaction } from './types.js';

/** Identidade de um lançamento para achar duplicados (mesmo dia, valor e estabelecimento). */
export const fingerprint = (t: Pick<Transaction, 'date' | 'amount' | 'description'>) =>
  `${t.date}|${Math.round(t.amount * 100)}|${merchantKey(t.description)}`;

/**
 * Marca quais lançamentos novos já existem. Lançamentos iguais dentro do mesmo
 * arquivo (ex.: dois cafés de R$ 8 no mesmo dia) NÃO são duplicados entre si.
 */
export function markDuplicates<T extends Pick<Transaction, 'date' | 'amount' | 'description'>>(existing: Transaction[], incoming: T[]): (T & { duplicate: boolean })[] {
  const counts = new Map<string, number>();
  for (const t of existing) counts.set(fingerprint(t), (counts.get(fingerprint(t)) ?? 0) + 1);
  return incoming.map(t => {
    const fp = fingerprint(t);
    const left = counts.get(fp) ?? 0;
    if (left > 0) {
      counts.set(fp, left - 1);
      return { ...t, duplicate: true };
    }
    return { ...t, duplicate: false };
  });
}

/** Valida a data AAAA-MM-DD (com dia real). */
export function isIsoDate(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

export interface RawTx {
  date?: unknown;
  description?: unknown;
  amount?: unknown;
  category?: unknown;
  installment?: unknown;
}

/**
 * Converte o que veio da IA ou de um arquivo em lançamentos válidos.
 * Descarta linhas sem data/valor; categoria desconhecida vira palpite por palavra-chave;
 * regras aprendidas do usuário têm a palavra final.
 */
export function sanitize(raw: RawTx[], opts: { account: string; source: Transaction['source']; rules?: CategoryRule[] }): Transaction[] {
  const out: Transaction[] = [];
  for (const r of raw.slice(0, 2000)) {
    const date = typeof r.date === 'string' ? r.date.trim() : '';
    const amount = typeof r.amount === 'number' ? r.amount : Number(r.amount);
    if (!isIsoDate(date) || !Number.isFinite(amount) || amount === 0 || Math.abs(amount) > 1e8) continue;
    const description = String(r.description ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) || 'Sem descrição';
    let category: CategoryId = isCategoryId(r.category) ? r.category : guessCategory(description, amount);
    if (category === 'outros') category = guessCategory(description, amount);
    // Sinal e categoria precisam combinar: entrada não pode ser "Mercado", saída não pode ser "Salário"
    if (amount > 0 && !['salario', 'renda_extra', 'transferencia', 'fatura', 'investimentos'].includes(category)) category = 'renda_extra';
    if (amount < 0 && (category === 'salario' || category === 'renda_extra')) category = guessCategory(description, amount);
    const installment = typeof r.installment === 'string' && /^\d{1,2}\s*\/\s*\d{1,2}$/.test(r.installment.trim()) ? r.installment.replace(/\s/g, '') : undefined;
    const tx: Transaction = { id: uid(), date, description, amount: round2(amount), category, account: opts.account, source: opts.source, installment };
    out.push(opts.rules ? applyRules(tx, opts.rules) : tx);
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

export { CATEGORY_IDS };
