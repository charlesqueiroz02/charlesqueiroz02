import { categoryLabel, isCategoryId, type CategoryId } from './categories';
import { guessCategory } from './categorize';
import { brl, monthLabel, round2, uid } from './format';
import { monthlyNeeded, progress, sortGoals } from './goals';
import { buildAdvisorInput } from './advisor';
import { METHODS } from './methods';
import { accountSummary, overview, topMerchants } from './summary';
import { isIsoDate } from './transactions';
import { METHOD_IDS, SCREENS, TOOL_BY_NAME } from './assistantTools';
import type { AppData, Goal, MethodId, Settings, Transaction } from './types';

/**
 * Executa no aparelho as ferramentas que o assistente pede.
 * Leitura: devolve só o necessário. Alteração: primeiro vira um texto para a pessoa
 * confirmar (describeChange); só depois do "Confirmar" é aplicada (planChange → ações do store).
 */

type Args = Record<string, any>;
const MONTH_RE = /^\d{4}-\d{2}$/;
const num = (v: unknown) => (typeof v === 'number' ? v : Number(v));
const text = (v: unknown, n = 80) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);

function filterTxs(txs: Transaction[], a: Args) {
  const needle = text(a.texto, 60).toLowerCase();
  return txs.filter(
    t =>
      (!MONTH_RE.test(a.mes ?? '') || t.date.startsWith(a.mes)) &&
      (!a.conta || t.account === a.conta) &&
      (!isCategoryId(a.categoria) || t.category === a.categoria) &&
      (a.tipo !== 'entrada' || t.amount > 0) &&
      (a.tipo !== 'saida' || t.amount < 0) &&
      (!needle || t.description.toLowerCase().includes(needle)),
  );
}

const goalView = (g: Goal) => ({
  id: g.id,
  nome: g.name,
  alvo: g.target,
  guardado: g.saved,
  prazo: g.deadline,
  prioridade: g.priority,
  progressoPct: Math.round(progress(g)),
  precisaGuardarPorMes: monthlyNeeded(g),
});

/** Ferramentas de leitura. */
export function runReadTool(name: string, a: Args, data: AppData, now = new Date()): Record<string, unknown> {
  const real = data.transactions;
  switch (name) {
    case 'resumo_financeiro': {
      const txs = filterTxs(real, { mes: a.mes, conta: a.conta });
      if (!txs.length) return { aviso: 'Nenhum lançamento para esse filtro.' };
      const ov = overview(txs);
      return {
        filtro: { mes: a.mes ?? 'todos', conta: a.conta ?? 'todas' },
        meses: ov.months,
        receitaMediaMensal: ov.avgIncome,
        despesaMediaMensal: ov.avgExpense,
        saldoMedioMensal: round2(ov.net / ov.months),
        taxaDePoupancaPct: ov.savingsRate,
        gastoMedioPorCategoria: Object.fromEntries(Object.entries(ov.avgByCategory).map(([k, v]) => [`${k} (${categoryLabel(k as CategoryId)})`, v])),
        gastoMedioPorGrupo: ov.avgByBucket,
        maioresEstabelecimentos: topMerchants(txs, 6).map(m => ({ nome: m.name.slice(0, 40), total: m.total, vezes: m.count })),
      };
    }
    case 'buscar_lancamentos': {
      const all = filterTxs(real, a).sort((x, y) => y.date.localeCompare(x.date));
      const limit = Math.min(40, Math.max(1, num(a.limite) || 20));
      return {
        encontrados: all.length,
        somaDosEncontrados: round2(all.reduce((s, t) => s + t.amount, 0)),
        mostrando: Math.min(limit, all.length),
        lancamentos: all.slice(0, limit).map(t => ({ id: t.id, data: t.date, descricao: t.description, valor: t.amount, categoria: t.category, conta: t.account, parcela: t.installment })),
      };
    }
    case 'listar_contas':
      return {
        contas: accountSummary(real).map(c => ({ conta: c.account, lancamentos: c.count, entradas: c.income, saidas: c.expense, de: c.first, ate: c.last, mesesSemLancamentos: c.missing })),
        bancosConectadosOpenFinance: data.connections.map(c => ({ banco: c.institution, ultimaSincronizacao: c.lastSync ?? 'nunca', situacao: c.status })),
      };
    case 'listar_metas':
      return data.goals.length ? { metas: sortGoals(data.goals).map(goalView) } : { metas: [], aviso: 'Nenhum objetivo cadastrado.' };
    case 'ver_orcamento': {
      if (!real.length) return { aviso: 'Sem lançamentos: importe um extrato para calcular o orçamento.' };
      const input = buildAdvisorInput(real, data.goals, data.settings, now);
      return {
        metodo: `${data.settings.method} (${METHODS[data.settings.method].name})`,
        rendaConsiderada: round2(input.result.income),
        rendaInformadaPelaPessoa: data.settings.monthlyIncome || 'não informada (usa a média importada)',
        pagueSePrimeiroPct: data.settings.payYourselfPct,
        grupos: input.result.groups.map(g => ({ grupo: g.label, ideal: g.target, real: g.actual, tipo: g.isSpending ? 'limite de gasto' : 'mínimo a guardar' })),
        sobraMensal: input.result.surplus,
        rendaSemDestino: input.result.unassigned,
        envelopes: Object.fromEntries(Object.entries(data.settings.envelopes).map(([k, v]) => [k, v])),
        parcelasPorMes: input.installmentsMonthly,
        alertas: input.alerts,
        realocacoesCalculadas: input.reallocations,
      };
    }
  }
  return { erro: `Ferramenta desconhecida: ${name}` };
}

/** Ações que o store entende. */
export type StoreAction =
  | { type: 'addTransactions'; txs: Transaction[] }
  | { type: 'recategorize'; id: string; category: CategoryId; applyToSimilar: boolean }
  | { type: 'deleteTransactions'; ids: string[] }
  | { type: 'upsertGoal'; goal: Goal }
  | { type: 'deleteGoal'; id: string }
  | { type: 'settings'; patch: Partial<Settings> };

export interface ChangePlan {
  /** Frase para a pessoa confirmar */
  summary: string;
  actions: StoreAction[];
  /** O que volta para a IA depois de aplicado */
  result: Record<string, unknown>;
}

/** Valida e transforma uma ferramenta de alteração em ações. Erro = texto explicando o problema (volta para a IA). */
export function planChange(name: string, a: Args, data: AppData): ChangePlan | { error: string } {
  const findGoal = () => data.goals.find(g => g.id === a.id);
  switch (name) {
    case 'criar_meta': {
      const target = round2(num(a.valor_alvo));
      if (!text(a.nome) || !(target > 0)) return { error: 'Informe nome e valor positivo.' };
      if (!MONTH_RE.test(a.prazo ?? '')) return { error: 'Prazo deve ser AAAA-MM.' };
      const goal: Goal = { id: uid(), name: text(a.nome, 60), target, saved: Math.max(0, round2(num(a.ja_guardado) || 0)), deadline: a.prazo, priority: Math.min(5, Math.max(1, Math.round(num(a.prioridade) || 2))) };
      return { summary: `Criar o objetivo **${goal.name}**: ${brl(goal.target)} até ${monthLabel(goal.deadline)}${goal.saved ? `, já com ${brl(goal.saved)} guardados` : ''}.`, actions: [{ type: 'upsertGoal', goal }], result: { ok: true, meta: goalView(goal) } };
    }
    case 'editar_meta': {
      const g = findGoal();
      if (!g) return { error: 'Objetivo não encontrado. Use listar_metas para pegar o id.' };
      const next: Goal = { ...g };
      if (a.nome) next.name = text(a.nome, 60);
      if (a.valor_alvo !== undefined) { const v = round2(num(a.valor_alvo)); if (!(v > 0)) return { error: 'Valor inválido.' }; next.target = v; }
      if (a.prazo !== undefined) { if (!MONTH_RE.test(a.prazo)) return { error: 'Prazo deve ser AAAA-MM.' }; next.deadline = a.prazo; }
      if (a.prioridade !== undefined) next.priority = Math.min(5, Math.max(1, Math.round(num(a.prioridade) || g.priority)));
      const changes = [
        next.name !== g.name && `nome para “${next.name}”`,
        next.target !== g.target && `valor de ${brl(g.target)} para ${brl(next.target)}`,
        next.deadline !== g.deadline && `prazo para ${monthLabel(next.deadline)}`,
        next.priority !== g.priority && `prioridade para ${next.priority}`,
      ].filter(Boolean);
      if (!changes.length) return { error: 'Nada para mudar.' };
      return { summary: `Alterar **${g.name}**: ${changes.join(', ')}.`, actions: [{ type: 'upsertGoal', goal: next }], result: { ok: true, meta: goalView(next) } };
    }
    case 'registrar_aporte': {
      const g = findGoal();
      const v = round2(num(a.valor));
      if (!g) return { error: 'Objetivo não encontrado. Use listar_metas para pegar o id.' };
      if (!v || !Number.isFinite(v)) return { error: 'Valor inválido.' };
      const next = { ...g, saved: Math.max(0, round2(g.saved + v)) };
      return { summary: `${v > 0 ? 'Somar' : 'Tirar'} ${brl(Math.abs(v))} ${v > 0 ? 'ao' : 'do'} objetivo **${g.name}** (fica ${brl(next.saved)} de ${brl(g.target)}).`, actions: [{ type: 'upsertGoal', goal: next }], result: { ok: true, meta: goalView(next) } };
    }
    case 'excluir_meta': {
      const g = findGoal();
      if (!g) return { error: 'Objetivo não encontrado.' };
      return { summary: `Apagar o objetivo **${g.name}** (${brl(g.saved)} guardados de ${brl(g.target)}).`, actions: [{ type: 'deleteGoal', id: g.id }], result: { ok: true } };
    }
    case 'adicionar_lancamento': {
      const value = Math.abs(round2(num(a.valor)));
      const description = text(a.descricao, 120);
      if (!isIsoDate(a.data)) return { error: 'Data deve ser AAAA-MM-DD.' };
      if (!(value > 0) || value > 1e7) return { error: 'Valor inválido.' };
      if (!description) return { error: 'Informe a descrição.' };
      const amount = a.tipo === 'entrada' ? value : -value;
      let category: CategoryId = isCategoryId(a.categoria) ? a.categoria : guessCategory(description, amount);
      if (amount > 0 && !['salario', 'renda_extra', 'transferencia', 'investimentos'].includes(category)) category = 'renda_extra';
      const tx: Transaction = { id: uid(), date: a.data, description, amount, category, account: text(a.conta, 40) || 'Manual', source: 'manual' };
      return {
        summary: `Lançar ${amount < 0 ? 'saída' : 'entrada'} de **${brl(value)}**: “${description}” em ${a.data.split('-').reverse().join('/')}, categoria ${categoryLabel(category)}, conta ${tx.account}.`,
        actions: [{ type: 'addTransactions', txs: [tx] }],
        result: { ok: true, id: tx.id, categoria: category },
      };
    }
    case 'recategorizar': {
      const t = data.transactions.find(x => x.id === a.id);
      if (!t) return { error: 'Lançamento não encontrado. Use buscar_lancamentos para pegar o id.' };
      if (!isCategoryId(a.categoria)) return { error: 'Categoria inválida.' };
      const similar = a.aplicar_semelhantes !== false;
      return {
        summary: `Mudar “${t.description}” (${brl(t.amount)}) de ${categoryLabel(t.category)} para **${categoryLabel(a.categoria)}**${similar ? ', junto com os lançamentos do mesmo estabelecimento, e lembrar nas próximas importações' : ''}.`,
        actions: [{ type: 'recategorize', id: t.id, category: a.categoria, applyToSimilar: similar }],
        result: { ok: true },
      };
    }
    case 'excluir_lancamentos': {
      const ids = new Set(Array.isArray(a.ids) ? a.ids.slice(0, 50).map(String) : []);
      const found = data.transactions.filter(t => ids.has(t.id));
      if (!found.length) return { error: 'Nenhum dos lançamentos foi encontrado.' };
      const total = round2(found.reduce((s, t) => s + t.amount, 0));
      const sample = found.slice(0, 3).map(t => `“${t.description}”`).join(', ');
      return {
        summary: `Apagar **${found.length} ${found.length === 1 ? 'lançamento' : 'lançamentos'}** (${sample}${found.length > 3 ? '…' : ''}; soma ${brl(total)}).`,
        actions: [{ type: 'deleteTransactions', ids: found.map(t => t.id) }],
        result: { ok: true, apagados: found.length },
      };
    }
    case 'configurar_orcamento': {
      const patch: Partial<Settings> = {};
      const parts: string[] = [];
      if (a.metodo !== undefined) {
        if (!(METHOD_IDS as readonly string[]).includes(a.metodo)) return { error: 'Método inválido.' };
        patch.method = a.metodo as MethodId;
        parts.push(`método para **${METHODS[patch.method].name}**`);
      }
      if (a.renda_mensal !== undefined) {
        const v = round2(num(a.renda_mensal));
        if (!(v >= 0) || v > 1e7) return { error: 'Renda inválida.' };
        patch.monthlyIncome = v;
        parts.push(v ? `renda mensal para **${brl(v)}**` : 'renda para a **média importada**');
      }
      if (a.pague_se_primeiro_pct !== undefined) {
        const v = Math.round(num(a.pague_se_primeiro_pct));
        if (!(v >= 1 && v <= 60)) return { error: 'Porcentagem deve ficar entre 1 e 60.' };
        patch.payYourselfPct = v;
        parts.push(`pague-se primeiro para **${v}%**`);
      }
      if (!parts.length) return { error: 'Nada para mudar.' };
      return { summary: `Mudar o orçamento: ${parts.join(', ')}.`, actions: [{ type: 'settings', patch }], result: { ok: true } };
    }
    case 'definir_envelope': {
      if (!isCategoryId(a.categoria)) return { error: 'Categoria inválida.' };
      const v = round2(num(a.limite));
      if (!(v >= 0) || v > 1e7) return { error: 'Limite inválido.' };
      const envelopes = { ...data.settings.envelopes };
      if (v) envelopes[a.categoria] = v;
      else delete envelopes[a.categoria];
      return {
        summary: v ? `Limite mensal de **${categoryLabel(a.categoria)}**: ${brl(v)}.` : `Remover o limite de **${categoryLabel(a.categoria)}**.`,
        actions: [{ type: 'settings', patch: { envelopes } }],
        result: { ok: true },
      };
    }
  }
  return { error: `Ferramenta desconhecida: ${name}` };
}

export const isScreen = (v: unknown): v is (typeof SCREENS)[number] => typeof v === 'string' && (SCREENS as readonly string[]).includes(v);
export const toolKind = (name: string) => TOOL_BY_NAME.get(name)?.kind;

/** Resumo curto mandado a cada mensagem, para a IA já saber o básico sem chamar ferramentas. */
export function assistantContext(data: AppData, screen: string): string {
  const txs = data.transactions;
  if (!txs.length) return `Tela aberta: ${screen}. Nenhum lançamento importado ainda. Objetivos: ${data.goals.length}.`;
  const ov = overview(txs);
  const dates = txs.map(t => t.date).sort();
  const accounts = accountSummary(txs);
  return [
    `Tela aberta: ${screen}.`,
    `${txs.length} lançamentos de ${dates[0]} a ${dates[dates.length - 1]} (${ov.months} meses).`,
    `Renda média ${brl(ov.avgIncome)}/mês, gasto médio ${brl(ov.avgExpense)}/mês, poupança ${ov.savingsRate}%.`,
    `Contas: ${accounts.map(a => a.account).slice(0, 8).join(', ')}.`,
    `Método: ${METHODS[data.settings.method].name}. Renda informada: ${data.settings.monthlyIncome ? brl(data.settings.monthlyIncome) : 'não (usa média)'}.`,
    `Objetivos: ${data.goals.length ? data.goals.map(g => `${g.name} (${Math.round(progress(g))}%)`).join(', ') : 'nenhum'}.`,
    txs.some(t => t.source === 'exemplo') ? 'Atenção: há dados de EXEMPLO carregados.' : '',
  ]
    .filter(Boolean)
    .join(' ');
}
