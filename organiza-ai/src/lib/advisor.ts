import { categoryLabel, type CategoryId } from './categories.js';
import { merchantKey } from './categorize.js';
import { brl0, pct, round2 } from './format.js';
import { emergencyTarget, isEmergencyGoal, monthlyNeeded, sortGoals } from './goals.js';
import { DEBT_MIN, METHODS, evaluateMethod, proposeReallocations, type MethodResult } from './methods.js';
import { overview, topMerchants, type Overview } from './summary.js';
import type { AdvisorPlan, Goal, Settings, Transaction } from './types.js';

/** Compromissos de parcelas ainda a pagar ("3/10" → faltam 7 parcelas). */
export function pendingInstallments(txs: Transaction[]) {
  const latest = new Map<string, { description: string; amount: number; paid: number; total: number }>();
  for (const t of txs) {
    const m = t.installment?.match(/(\d+)\s*\/\s*(\d+)/);
    if (!m || t.amount >= 0) continue;
    const paid = Number(m[1]);
    const total = Number(m[2]);
    if (!(total > 1 && paid <= total)) continue;
    const key = `${merchantKey(t.description)}|${Math.round(-t.amount)}|${total}`;
    const cur = latest.get(key);
    if (!cur || paid > cur.paid) latest.set(key, { description: t.description, amount: -t.amount, paid, total });
  }
  const items = Array.from(latest.values()).filter(i => i.paid < i.total);
  return {
    items,
    monthly: round2(items.reduce((s, i) => s + i.amount, 0)),
    remaining: round2(items.reduce((s, i) => s + i.amount * (i.total - i.paid), 0)),
  };
}

/** Alertas objetivos tirados dos lançamentos (não dependem da IA). */
export function detectAlerts(txs: Transaction[], ov: Overview, income: number): string[] {
  const alerts: string[] = [];
  if (!txs.length) return alerts;
  if (income > 0 && ov.avgExpense > income) {
    alerts.push(`Você gasta em média ${brl0(ov.avgExpense)} por mês, ${brl0(ov.avgExpense - income)} a mais do que ganha. Priorize cortar antes de investir.`);
  }
  const fees = txs.filter(t => t.amount < 0 && /juros|iof|multa|encargo|rotativo|anuidade|tarifa/i.test(t.description));
  const feeTotal = round2(fees.reduce((s, t) => s - t.amount, 0));
  if (feeTotal > 0) alerts.push(`Foram ${brl0(feeTotal)} em juros, multas, IOF, anuidade ou tarifas no período. Esse dinheiro não compra nada: negocie, troque de conta ou pague a fatura inteira.`);
  const subs = txs.filter(t => t.category === 'assinaturas' && t.amount < 0);
  const subNames = new Set(subs.map(t => merchantKey(t.description)));
  if (subNames.size >= 3) alerts.push(`Há ${subNames.size} assinaturas ativas (${brl0((ov.avgByCategory.assinaturas ?? 0))}/mês). Revise as que você não usou no último mês.`);
  const inst = pendingInstallments(txs);
  if (inst.items.length) alerts.push(`Você tem ${inst.items.length} compras parceladas em andamento: ${brl0(inst.monthly)}/mês e ${brl0(inst.remaining)} ainda a pagar. Evite novas parcelas até esse valor cair.`);
  const others = ov.avgByCategory.outros ?? 0;
  if (ov.avgExpense > 0 && others / ov.avgExpense > 0.15) alerts.push(`${pct((others / ov.avgExpense) * 100)} dos gastos estão em "Outros gastos". Recategorize na aba Lançamentos para o plano ficar mais preciso.`);
  const delivery = ov.avgByCategory.restaurantes ?? 0;
  const market = ov.avgByCategory.mercado ?? 0;
  if (delivery > 0 && market > 0 && delivery > market) alerts.push(`Restaurantes e delivery (${brl0(delivery)}/mês) já passam do mercado (${brl0(market)}/mês).`);
  return alerts;
}

export interface AdvisorInput {
  overview: Overview;
  result: MethodResult;
  goals: Goal[];
  alerts: string[];
  reallocations: ReturnType<typeof proposeReallocations>;
  topMerchants: ReturnType<typeof topMerchants>;
  installmentsMonthly: number;
}

export function buildAdvisorInput(txs: Transaction[], goals: Goal[], settings: Settings, now = new Date()): AdvisorInput {
  const ov = overview(txs);
  const result = evaluateMethod(ov, settings);
  return {
    overview: ov,
    result,
    goals,
    alerts: detectAlerts(txs, ov, result.income),
    reallocations: proposeReallocations(result, ov, goals, now),
    topMerchants: topMerchants(txs, 8),
    installmentsMonthly: pendingInstallments(txs).monthly,
  };
}

/**
 * O que vai para a IA: SÓ números agregados (médias por categoria, metas, alertas).
 * Nenhuma descrição de lançamento, nome de banco ou dado pessoal sai do aparelho aqui,
 * exceto os nomes dos estabelecimentos onde mais se gasta (ajudam a IA a ser concreta).
 */
export function advisorPayload(input: AdvisorInput, question = '') {
  const { overview: ov, result } = input;
  return {
    metodo: METHODS[result.method].name,
    mesesAnalisados: ov.months,
    rendaMensal: round2(result.income),
    gastoMensalMedio: ov.avgExpense,
    taxaDePoupancaPct: ov.savingsRate,
    sobraMensal: result.surplus,
    gastoMedioPorCategoria: Object.fromEntries(
      Object.entries(ov.avgByCategory).map(([k, v]) => [categoryLabel(k as CategoryId), v]),
    ),
    gruposDoMetodo: result.groups.map(g => ({ grupo: g.label, ideal: g.target, real: g.actual, tipo: g.isSpending ? 'limite de gasto' : 'mínimo a guardar' })),
    rendaSemDestino: result.unassigned,
    parcelasPorMes: input.installmentsMonthly,
    maioresEstabelecimentos: input.topMerchants.map(m => ({ nome: m.name.slice(0, 40), total: m.total, vezes: m.count })),
    objetivos: sortGoals(input.goals).map(g => ({ nome: g.name, alvo: g.target, guardado: g.saved, prazo: g.deadline, precisaPorMes: monthlyNeeded(g) })),
    alertas: input.alerts,
    realocacoesCalculadas: input.reallocations,
    pergunta: question.slice(0, 400),
  };
}

/** Plano automático (regras do app). Usado quando a IA não está disponível. */
export function fallbackPlan(input: AdvisorInput): AdvisorPlan {
  const { overview: ov, result } = input;
  const over = result.groups.filter(g => g.isSpending && g.actual >= g.target + 10);
  const short = result.groups.filter(g => !g.isSpending && g.actual + 10 <= g.target);
  const lines: string[] = [];
  lines.push(`Renda considerada: ${brl0(result.income)}/mês. Gasto médio: ${brl0(ov.avgExpense)}/mês em ${ov.months} ${ov.months === 1 ? 'mês' : 'meses'} analisados. Você poupa ou investe ${pct(ov.savingsRate)} da renda.`);
  if (!over.length && !short.length) lines.push(`Pelo método ${METHODS[result.method].name}, seu orçamento está equilibrado. O foco agora é dar destino à sobra e acelerar os objetivos.`);
  if (over.length) lines.push(`Acima do ideal: ${over.map(g => `${g.label} (${brl0(g.actual)} para ${brl0(g.target)})`).join('; ')}.`);
  if (short.length) lines.push(`Abaixo do mínimo: ${short.map(g => `${g.label} (${brl0(g.actual)} para ${brl0(g.target)})`).join('; ')}.`);
  if (result.unassigned !== undefined && Math.abs(result.unassigned) >= 1) {
    lines.push(result.unassigned > 0
      ? `No orçamento base zero ainda faltam ${brl0(result.unassigned)} da renda sem destino: mande para objetivos.`
      : `O plano passa da renda em ${brl0(-result.unassigned)}: reduza algum envelope.`);
  }

  const goalSuggestions: AdvisorPlan['goalSuggestions'] = [];
  if (!input.goals.some(isEmergencyGoal)) {
    const target = emergencyTarget(ov);
    if (target > 0) goalSuggestions.push({ name: 'Reserva de emergência', target, monthly: round2(target / 24), why: '6 meses de gastos essenciais, guardados em um investimento com liquidez diária (Tesouro Selic ou CDB com liquidez diária).' });
  }
  if ((ov.avgByCategory.dividas ?? 0) >= DEBT_MIN) goalSuggestions.push({ name: 'Zerar dívidas com juros', target: round2((ov.avgByCategory.dividas ?? 0) * 6), monthly: round2((ov.avgByCategory.dividas ?? 0) * 0.5), why: 'Juros do cartão e do cheque especial passam de 10% ao mês: quitar é o melhor "investimento".' });

  return {
    source: 'automatico',
    diagnosis: lines.join('\n'),
    reallocations: input.reallocations,
    goalSuggestions,
    alerts: input.alerts,
    nextSteps: [
      'Confira as categorias na aba Lançamentos: o app aprende cada correção.',
      'Agende uma transferência automática no dia do salário com o valor das realocações.',
      'Importe o extrato do próximo mês para acompanhar a evolução.',
    ],
  };
}
