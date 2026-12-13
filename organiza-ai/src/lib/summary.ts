import { CATEGORIES, categoryBucket, type Bucket, type CategoryId } from './categories.js';
import { merchantKey } from './categorize.js';
import { round2 } from './format.js';
import type { Transaction } from './types.js';

export interface MonthPoint {
  month: string;
  income: number;
  /** Todas as saídas, menos as movimentações entre contas */
  expense: number;
  /** Gastos do dia a dia (saídas menos investimentos) */
  consumption: number;
  invested: number;
  /** income - expense */
  net: number;
}

const month = (t: Transaction) => t.date.slice(0, 7);
const counts = (t: Transaction) => categoryBucket(t.category) !== 'neutro';

export function monthsIn(txs: Transaction[]): string[] {
  return Array.from(new Set(txs.map(month))).sort();
}

export function monthlySeries(txs: Transaction[]): MonthPoint[] {
  const map = new Map<string, MonthPoint>();
  for (const t of txs) {
    if (!counts(t)) continue;
    const m = month(t);
    const p = map.get(m) ?? { month: m, income: 0, expense: 0, consumption: 0, invested: 0, net: 0 };
    if (t.amount > 0) p.income += t.amount;
    else {
      p.expense += -t.amount;
      if (t.category === 'investimentos') p.invested += -t.amount;
      else p.consumption += -t.amount;
    }
    map.set(m, p);
  }
  return Array.from(map.values())
    .sort((a, b) => a.month.localeCompare(b.month))
    .map(p => ({
      ...p,
      income: round2(p.income),
      expense: round2(p.expense),
      consumption: round2(p.consumption),
      invested: round2(p.invested),
      net: round2(p.income - p.expense),
    }));
}

/** Total gasto por categoria (valores positivos), do maior para o menor. */
export function categoryTotals(txs: Transaction[]): { category: CategoryId; total: number }[] {
  const map = new Map<CategoryId, number>();
  for (const t of txs) {
    if (t.amount >= 0 || !counts(t)) continue;
    map.set(t.category, (map.get(t.category) ?? 0) + -t.amount);
  }
  return Array.from(map, ([category, total]) => ({ category, total: round2(total) })).sort((a, b) => b.total - a.total);
}

export interface Overview {
  /** Quantos meses têm dados (mínimo 1, para as médias) */
  months: number;
  income: number;
  expense: number;
  consumption: number;
  investments: number;
  net: number;
  /** % da renda que sobrou ou foi investida */
  savingsRate: number;
  avgIncome: number;
  avgExpense: number;
  /** Média mensal de gasto por categoria */
  avgByCategory: Partial<Record<CategoryId, number>>;
  /** Média mensal de gasto por grupo */
  avgByBucket: Record<Bucket, number>;
}

export function overview(txs: Transaction[]): Overview {
  const series = monthlySeries(txs);
  const months = Math.max(1, monthsIn(txs).length);
  const sum = (k: keyof MonthPoint) => series.reduce((s, p) => s + (p[k] as number), 0);
  const income = sum('income');
  const expense = sum('expense');
  const consumption = sum('consumption');
  const investments = sum('invested');
  const avgByCategory: Partial<Record<CategoryId, number>> = {};
  const avgByBucket: Record<Bucket, number> = { essencial: 0, estilo: 0, futuro: 0, receita: 0, neutro: 0 };
  for (const { category, total } of categoryTotals(txs)) {
    const avg = round2(total / months);
    avgByCategory[category] = avg;
    avgByBucket[categoryBucket(category)] += avg;
  }
  for (const k of Object.keys(avgByBucket) as Bucket[]) avgByBucket[k] = round2(avgByBucket[k]);
  return {
    months,
    income: round2(income),
    expense: round2(expense),
    consumption: round2(consumption),
    investments: round2(investments),
    net: round2(income - expense),
    savingsRate: income > 0 ? round2(((income - consumption) / income) * 100) : 0,
    avgIncome: round2(income / months),
    avgExpense: round2(expense / months),
    avgByCategory,
    avgByBucket,
  };
}

/** Onde o dinheiro mais vai: estabelecimentos com maior gasto. */
export function topMerchants(txs: Transaction[], n = 8) {
  const map = new Map<string, { name: string; total: number; count: number; category: CategoryId }>();
  for (const t of txs) {
    if (t.amount >= 0 || !counts(t)) continue;
    const key = merchantKey(t.description) || t.description;
    const cur = map.get(key) ?? { name: t.description, total: 0, count: 0, category: t.category };
    cur.total += -t.amount;
    cur.count++;
    map.set(key, cur);
  }
  return Array.from(map.values())
    .map(m => ({ ...m, total: round2(m.total) }))
    .sort((a, b) => b.total - a.total)
    .slice(0, n);
}

export const categoryOrder = new Map(CATEGORIES.map((c, i) => [c.id, i]));

export interface AccountSummary {
  account: string;
  count: number;
  /** Entradas e saídas que contam (sem transferências entre contas nem pagamento de fatura) */
  income: number;
  expense: number;
  first: string;
  last: string;
  /** Meses (AAAA-MM) entre o primeiro lançamento desta conta e o último mês importado em geral, sem nenhum lançamento desta conta */
  missing: string[];
}

/** Um resumo por banco/cartão: quanto entra e sai em cada um e quais meses ficaram sem importar. */
export function accountSummary(txs: Transaction[]): AccountSummary[] {
  const all = monthsIn(txs);
  const lastMonth = all[all.length - 1] ?? '';
  const map = new Map<string, { txs: Transaction[] }>();
  for (const t of txs) {
    const key = t.account || 'Sem conta';
    (map.get(key) ?? map.set(key, { txs: [] }).get(key)!).txs.push(t);
  }
  return Array.from(map, ([account, { txs: list }]) => {
    const dates = list.map(t => t.date).sort();
    const own = new Set(list.map(month));
    const firstMonth = dates[0].slice(0, 7);
    let income = 0;
    let expense = 0;
    for (const t of list) {
      if (!counts(t)) continue;
      if (t.amount > 0) income += t.amount;
      else expense += -t.amount;
    }
    return {
      account,
      count: list.length,
      income: round2(income),
      expense: round2(expense),
      first: dates[0],
      last: dates[dates.length - 1],
      missing: all.filter(m => m >= firstMonth && m <= lastMonth && !own.has(m)),
    };
  }).sort((a, b) => b.expense + b.income - (a.expense + a.income));
}
