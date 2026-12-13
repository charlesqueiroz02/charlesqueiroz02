import { CATEGORIES, EXPENSE_CATEGORIES, categoryBucket, categoryLabel, type CategoryId } from './categories.js';
import { emergencyTarget, isEmergencyGoal, monthlyNeeded, sortGoals } from './goals.js';
import { brl0, round2 } from './format.js';
import type { Overview } from './summary.js';
import type { Goal, MethodId, Reallocation, Settings } from './types.js';

export const METHODS: Record<MethodId, { name: string; short: string; how: string }> = {
  '50-30-20': {
    name: '50/30/20',
    short: '50% essenciais, 30% estilo de vida, 20% futuro',
    how: 'Metade da renda paga o que é essencial (moradia, mercado, contas). Até 30% vai para escolhas pessoais. Pelo menos 20% vai para investir e quitar dívidas.',
  },
  '70-20-10': {
    name: '70/20/10',
    short: '70% para viver, 20% investir, 10% dívidas',
    how: 'Bom para quem tem renda apertada ou dívidas: 70% cobre todo o custo de vida, 20% vai para investimentos e 10% para quitar dívidas (ou doar/realizar sonhos, se não houver dívida).',
  },
  envelopes: {
    name: 'Envelopes',
    short: 'Um limite mensal para cada categoria',
    how: 'Cada categoria vira um "envelope" com um valor. Acabou o envelope, acabou o gasto naquela categoria no mês. O app sugere limites a partir do seu histórico.',
  },
  'base-zero': {
    name: 'Orçamento base zero',
    short: 'Cada real da renda recebe uma função',
    how: 'Renda menos tudo o que foi planejado tem que dar zero: o que não tem destino vai para objetivos ou investimentos. Usa os mesmos limites dos envelopes.',
  },
  'pague-se-primeiro': {
    name: 'Pague-se primeiro',
    short: 'Separe uma % assim que o dinheiro entra',
    how: 'No dia do salário, uma porcentagem fixa vai direto para investimentos e objetivos. O resto é livre para gastar sem culpa.',
  },
};

export interface GroupResult {
  key: string;
  label: string;
  /** % da renda (quando o método usa porcentagens) */
  pct?: number;
  target: number;
  actual: number;
  /** true = o ideal é gastar ATÉ o alvo; false = o ideal é chegar PELO MENOS no alvo (reservas) */
  isSpending: boolean;
  categories: CategoryId[];
}

export interface MethodResult {
  method: MethodId;
  income: number;
  groups: GroupResult[];
  /** Sobra mensal que não foi gasta nem investida */
  surplus: number;
  /** Base zero: renda ainda sem destino no plano */
  unassigned?: number;
}

const essentials = CATEGORIES.filter(c => c.bucket === 'essencial').map(c => c.id) as CategoryId[];
const lifestyle = CATEGORIES.filter(c => c.bucket === 'estilo').map(c => c.id) as CategoryId[];

const sumOf = (ov: Overview, cats: CategoryId[]) => round2(cats.reduce((s, c) => s + (ov.avgByCategory[c] ?? 0), 0));

/** Renda usada nos cálculos: a informada pelo usuário ou a média importada. */
export const incomeFor = (ov: Overview, settings: Settings) => (settings.monthlyIncome > 0 ? settings.monthlyIncome : ov.avgIncome);

export function evaluateMethod(ov: Overview, settings: Settings): MethodResult {
  const income = incomeFor(ov, settings);
  const spentAll = sumOf(ov, EXPENSE_CATEGORIES);
  const surplus = round2(Math.max(0, income - spentAll));
  const inv = ov.avgByCategory.investimentos ?? 0;
  const debt = ov.avgByCategory.dividas ?? 0;
  const g = (key: string, label: string, pct: number, actual: number, isSpending: boolean, categories: CategoryId[]): GroupResult => ({
    key, label, pct, target: round2((income * pct) / 100), actual: round2(actual), isSpending, categories,
  });

  switch (settings.method) {
    case '50-30-20':
      return {
        method: settings.method, income, surplus,
        groups: [
          g('essencial', 'Essenciais', 50, sumOf(ov, essentials), true, essentials),
          g('estilo', 'Estilo de vida', 30, sumOf(ov, lifestyle), true, lifestyle),
          // A sobra parada também conta como "futuro": é dinheiro que não foi consumido
          g('futuro', 'Futuro', 20, inv + debt + surplus, false, ['investimentos', 'dividas']),
        ],
      };
    case '70-20-10':
      return {
        method: settings.method, income, surplus,
        groups: [
          g('viver', 'Custo de vida', 70, sumOf(ov, [...essentials, ...lifestyle]), true, [...essentials, ...lifestyle]),
          g('investir', 'Investir', 20, inv + surplus, false, ['investimentos']),
          g('dividas', 'Dívidas', 10, debt, false, ['dividas']),
        ],
      };
    case 'pague-se-primeiro': {
      const p = Math.min(80, Math.max(1, settings.payYourselfPct || 15));
      return {
        method: settings.method, income, surplus,
        groups: [
          g('voce', 'Você primeiro', p, inv + surplus, false, ['investimentos']),
          g('livre', 'Livre para gastar', 100 - p, spentAll - inv, true, EXPENSE_CATEGORIES.filter(c => c !== 'investimentos')),
        ],
      };
    }
    case 'envelopes':
    case 'base-zero': {
      const env = { ...suggestEnvelopes(ov), ...settings.envelopes };
      const groups = EXPENSE_CATEGORIES
        .filter(c => (env[c] ?? 0) > 0 || (ov.avgByCategory[c] ?? 0) > 0)
        .map<GroupResult>(c => ({
          key: c, label: categoryLabel(c), target: round2(env[c] ?? 0), actual: round2(ov.avgByCategory[c] ?? 0),
          isSpending: c !== 'investimentos', categories: [c],
        }));
      const planned = groups.reduce((s, x) => s + x.target, 0);
      return {
        method: settings.method, income, surplus, groups,
        unassigned: settings.method === 'base-zero' ? round2(income - planned) : undefined,
      };
    }
  }
}

/**
 * Limites sugeridos por categoria a partir da média: essenciais ficam iguais
 * (arredondados para cima), estilo de vida recebe um corte de 15%.
 */
export function suggestEnvelopes(ov: Overview): Partial<Record<CategoryId, number>> {
  const out: Partial<Record<CategoryId, number>> = {};
  for (const c of EXPENSE_CATEGORIES) {
    const avg = ov.avgByCategory[c] ?? 0;
    if (avg <= 0) continue;
    const factor = categoryBucket(c) === 'estilo' ? 0.85 : 1;
    out[c] = Math.ceil((avg * factor) / 10) * 10;
  }
  return out;
}

/** Abaixo disso, "dívidas e juros" são só tarifas/IOF avulsos, não uma dívida a quitar. */
export const DEBT_MIN = 100;

/** Quanto se pode cortar, no máximo, de cada tipo de categoria em um mês. */
const MAX_CUT: Record<string, number> = { estilo: 0.35, essencial: 0.1 };

/** Destinos do dinheiro liberado, em ordem de prioridade, com quanto cada um precisa por mês. */
export function destinations(ov: Overview, goals: Goal[], now = new Date()): { name: string; need: number; why: string }[] {
  const out: { name: string; need: number; why: string }[] = [];
  const hasCostlyDebt = (ov.avgByCategory.dividas ?? 0) >= DEBT_MIN;
  if (hasCostlyDebt) out.push({ name: 'Quitar dívidas com juros', need: round2((ov.avgByCategory.dividas ?? 0) * 0.5), why: 'juros de cartão e empréstimo custam mais do que qualquer investimento rende' });
  const emergencyGoal = goals.find(isEmergencyGoal);
  if (!emergencyGoal) {
    const target = emergencyTarget(ov);
    if (target > 0) out.push({ name: 'Reserva de emergência', need: round2(target / 24), why: `meta de 6 meses de gastos essenciais (${brl0(target)}) em 24 meses` });
  }
  for (const goal of sortGoals(goals)) {
    const need = monthlyNeeded(goal, now);
    if (need > 0) out.push({ name: goal.name, need, why: `objetivo com prazo em ${goal.deadline.split('-').reverse().join('/')}` });
  }
  out.push({ name: 'Investimentos de longo prazo', need: Infinity, why: 'o que sobrar trabalha a seu favor' });
  return out;
}

/**
 * Propõe realocações: corta o excesso dos grupos acima do ideal (começando pelo
 * estilo de vida, nunca pelas dívidas) e distribui o valor pelos destinos.
 * Se não houver excesso mas sobrar dinheiro parado, sugere dar destino à sobra.
 */
export function proposeReallocations(result: MethodResult, ov: Overview, goals: Goal[], now = new Date()): Reallocation[] {
  const envelopeMode = result.method === 'envelopes' || result.method === 'base-zero';
  const cuts: { from: string; amount: number; reason: string }[] = [];

  for (const grp of result.groups) {
    if (!grp.isSpending) continue;
    let excess = round2(grp.actual - grp.target);
    if (excess < 1) continue;
    const cats = grp.categories
      .filter(c => c !== 'dividas' && c !== 'investimentos' && (ov.avgByCategory[c] ?? 0) > 0)
      .sort((a, b) => {
        const ea = categoryBucket(a) === 'estilo' ? 0 : 1;
        const eb = categoryBucket(b) === 'estilo' ? 0 : 1;
        return ea - eb || (ov.avgByCategory[b] ?? 0) - (ov.avgByCategory[a] ?? 0);
      });
    for (const c of cats) {
      if (excess < 1) break;
      const avg = ov.avgByCategory[c] ?? 0;
      const cap = envelopeMode ? excess : avg * (MAX_CUT[categoryBucket(c)] ?? 0);
      const amount = Math.floor(Math.min(cap, excess) / 10) * 10;
      if (amount < 10) continue;
      excess -= amount;
      cuts.push({
        from: categoryLabel(c),
        amount,
        reason: envelopeMode
          ? `gasto médio de ${brl0(avg)} passa do limite de ${brl0(grp.target)}`
          : `${grp.label} está em ${brl0(grp.actual)}, acima dos ${grp.pct}% ideais (${brl0(grp.target)})`,
      });
    }
  }

  if (result.surplus >= 50) {
    const notCoveredByInvest = round2(result.surplus);
    cuts.push({ from: 'Sobra parada na conta', amount: Math.floor(notCoveredByInvest / 10) * 10, reason: 'dinheiro que sobra todo mês sem destino perde para a inflação' });
  }

  const dest = destinations(ov, goals, now).map(d => ({ ...d, left: d.need }));
  const out: Reallocation[] = [];
  for (const cut of cuts) {
    let remaining = cut.amount;
    for (const d of dest) {
      if (remaining < 1) break;
      if (d.left < 1) continue;
      const take = Math.min(remaining, d.left);
      const amount = round2(take);
      remaining -= take;
      d.left -= take;
      out.push({ from: cut.from, to: d.name, amount, reason: `${cut.reason}; destino: ${d.why}` });
    }
  }
  return out;
}
