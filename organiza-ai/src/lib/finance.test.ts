import { describe, expect, it } from 'vitest';
import { applyRules, guessCategory, learnRule, merchantKey } from './categorize.js';
import { parseBRNumber, parseCsv, parseDate, parseOfx } from './fileParsers.js';
import { emergencyTarget, monthlyNeeded, monthsToReach } from './goals.js';
import { evaluateMethod, proposeReallocations } from './methods.js';
import { advisorPayload, buildAdvisorInput, fallbackPlan, pendingInstallments } from './advisor.js';
import { monthlySeries, overview } from './summary.js';
import { isIsoDate, markDuplicates, sanitize } from './transactions.js';
import { sampleData } from './sample.js';
import type { Goal, Settings, Transaction } from './types.js';

const tx = (date: string, description: string, amount: number, category: Transaction['category'], extra: Partial<Transaction> = {}): Transaction => ({
  id: `${date}${description}${amount}`, date, description, amount, category, account: 'Teste', source: 'manual', ...extra,
});
const settings = (patch: Partial<Settings> = {}): Settings => ({ method: '50-30-20', monthlyIncome: 0, envelopes: {}, payYourselfPct: 15, ...patch });

describe('números e datas brasileiros', () => {
  it.each([
    ['1.234,56', 1234.56],
    ['-1.234,56', -1234.56],
    ['R$ 45,90', 45.9],
    ['(45,90)', -45.9],
    ['45,90 D', -45.9],
    ['45,90 C', 45.9],
    ['1234.56', 1234.56],
    ['1,234.56', 1234.56],
    ['1.000.000', 1000000],
  ])('%s → %d', (input, expected) => expect(parseBRNumber(input)).toBe(expected));

  it('datas', () => {
    expect(parseDate('05/03/2026')).toBe('2026-03-05');
    expect(parseDate('5/3/26')).toBe('2026-03-05');
    expect(parseDate('2026-03-05')).toBe('2026-03-05');
    expect(parseDate('20260305120000[-3:BRT]')).toBe('2026-03-05');
    expect(isIsoDate('2026-02-30')).toBe(false);
    expect(isIsoDate('2026-02-28')).toBe(true);
  });
});

describe('CSV e OFX', () => {
  it('lê CSV com ponto e vírgula e colunas em português', () => {
    const rows = parseCsv('Data;Histórico;Valor\n05/03/2026;IFOOD *PIZZA;-45,90\n06/03/2026;"SALARIO; EMPRESA";5.000,00');
    expect(rows).toEqual([
      { date: '2026-03-05', description: 'IFOOD *PIZZA', amount: -45.9 },
      { date: '2026-03-06', description: 'SALARIO; EMPRESA', amount: 5000 },
    ]);
  });
  it('lê CSV com colunas de entrada e saída e inverte fatura', () => {
    expect(parseCsv('data,descricao,entrada,saida\n2026-03-01,Mercado,,120.50')[0].amount).toBe(-120.5);
    expect(parseCsv('date,title,amount\n2026-03-01,Uber,23.4', true)[0].amount).toBe(-23.4);
  });
  it('lê OFX', () => {
    const ofx = '<OFX><STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20260310<TRNAMT>-89.90<MEMO>NETFLIX</STMTTRN><STMTTRN><DTPOSTED>20260305<TRNAMT>3000.00<NAME>SALARIO</STMTTRN>';
    expect(parseOfx(ofx)).toEqual([
      { date: '2026-03-10', description: 'NETFLIX', amount: -89.9 },
      { date: '2026-03-05', description: 'SALARIO', amount: 3000 },
    ]);
  });
});

describe('categorização', () => {
  it.each([
    ['IFOOD *RESTAURANTE', -50, 'restaurantes'],
    ['PAG*UBER TRIP', -20, 'transporte'],
    ['PAGAMENTO FATURA CARTAO', -2000, 'fatura'],
    ['IOF COMPRA INTERNACIONAL', -3, 'dividas'],
    ['SALARIO EMPRESA', 5000, 'salario'],
    ['CALCADOS SILVA', -150, 'outros'], // "lca" não pode virar investimento
    ['LOJA DE MATERIAL ELETRICO', -80, 'outros'], // "rico" não pode virar investimento
    ['Netflix.com', -40, 'assinaturas'],
  ])('%s', (desc, amount, cat) => expect(guessCategory(desc, amount)).toBe(cat));

  it('aprende com a correção do usuário', () => {
    expect(merchantKey('PIX ENVIADO JOAO DA SILVA 12/03')).toBe('joao da silva');
    const rules = learnRule([], 'PIX ENVIADO JOAO DA SILVA', 'moradia');
    expect(applyRules({ description: 'Pix enviado Joao da Silva 05/04', category: 'outros' as const }, rules).category).toBe('moradia');
  });
});

describe('limpeza do que vem da IA', () => {
  it('descarta linhas inválidas e corrige sinal x categoria', () => {
    const out = sanitize(
      [
        { date: '2026-03-05', description: 'Mercado', amount: -100, category: 'mercado' },
        { date: '05/03/2026', description: 'data errada', amount: -1, category: 'outros' },
        { date: '2026-03-06', description: 'Estorno loja', amount: 50, category: 'compras' },
        { date: '2026-03-07', description: 'total', amount: 'abc', category: 'outros' },
        { date: '2026-03-08', description: 'Uber', amount: -15, category: 'categoria_inexistente', installment: '1 / 3' },
      ],
      { account: 'X', source: 'pdf' },
    );
    expect(out.map(t => [t.description, t.category])).toEqual([
      ['Mercado', 'mercado'],
      ['Estorno loja', 'renda_extra'],
      ['Uber', 'transporte'],
    ]);
    expect(out[2].installment).toBe('1/3');
  });

  it('marca duplicados, mas não lançamentos iguais do mesmo arquivo', () => {
    const existing = [tx('2026-03-05', 'CAFE', -8, 'restaurantes')];
    const incoming = [tx('2026-03-05', 'CAFE', -8, 'restaurantes'), tx('2026-03-05', 'CAFE', -8, 'restaurantes')];
    expect(markDuplicates(existing, incoming).map(t => t.duplicate)).toEqual([true, false]);
  });
});

describe('resumo e métodos', () => {
  const txs = [
    tx('2026-01-05', 'Salário', 5000, 'salario'),
    tx('2026-01-06', 'Aluguel', -2000, 'moradia'),
    tx('2026-01-10', 'Mercado', -800, 'mercado'),
    tx('2026-01-12', 'Restaurante', -1500, 'restaurantes'),
    tx('2026-01-20', 'CDB', -200, 'investimentos'),
    tx('2026-01-25', 'Pagamento fatura', -3000, 'fatura'), // neutro: não pode contar
    tx('2026-02-05', 'Salário', 5000, 'salario'),
    tx('2026-02-06', 'Aluguel', -2000, 'moradia'),
    tx('2026-02-10', 'Mercado', -800, 'mercado'),
    tx('2026-02-12', 'Restaurante', -1500, 'restaurantes'),
    tx('2026-02-20', 'CDB', -200, 'investimentos'),
  ];
  const ov = overview(txs);

  it('ignora pagamento de fatura e calcula médias', () => {
    expect(ov.months).toBe(2);
    expect(ov.avgIncome).toBe(5000);
    expect(ov.avgExpense).toBe(4500);
    expect(ov.avgByBucket.essencial).toBe(2800);
    expect(ov.savingsRate).toBe(14); // (5000 - 4300) / 5000
    expect(monthlySeries(txs).map(m => m.net)).toEqual([500, 500]);
  });

  it('50/30/20: estilo de vida acima e futuro abaixo', () => {
    const r = evaluateMethod(ov, settings());
    expect(r.groups.map(g => [g.key, g.target, g.actual])).toEqual([
      ['essencial', 2500, 2800],
      ['estilo', 1500, 1500],
      ['futuro', 1000, 700], // 200 investidos + 500 de sobra
    ]);
  });

  it('propõe cortar primeiro o estilo de vida e mandar para a reserva', () => {
    const r = evaluateMethod(ov, settings());
    const moves = proposeReallocations(r, ov, [], new Date(2026, 2, 1));
    expect(moves.length).toBeGreaterThan(0);
    expect(moves[0].to).toBe('Reserva de emergência');
    // Essenciais estão 300 acima: corte limitado a 10% de cada categoria essencial
    const fromEssentials = moves.filter(m => m.from === 'Moradia' || m.from === 'Mercado').reduce((s, m) => s + m.amount, 0);
    expect(fromEssentials).toBeLessThanOrEqual(300);
    expect(moves.every(m => m.amount > 0)).toBe(true);
  });

  it('envelopes: corta exatamente o que passou do limite', () => {
    const r = evaluateMethod(ov, settings({ method: 'envelopes', envelopes: { restaurantes: 1000 } }));
    const moves = proposeReallocations(r, ov, [], new Date(2026, 2, 1));
    expect(moves.filter(m => m.from === 'Restaurantes e delivery').reduce((s, m) => s + m.amount, 0)).toBe(500);
  });

  it('base zero mostra a renda sem destino', () => {
    const r = evaluateMethod(ov, settings({ method: 'base-zero', envelopes: { moradia: 2000, mercado: 800, restaurantes: 1000, investimentos: 200 } }));
    expect(r.unassigned).toBe(1000);
  });

  it('pague-se primeiro usa a % escolhida', () => {
    const r = evaluateMethod(ov, settings({ method: 'pague-se-primeiro', payYourselfPct: 10 }));
    expect(r.groups[0]).toMatchObject({ key: 'voce', target: 500, actual: 700 });
  });

  it('renda informada pelo usuário substitui a média', () => {
    expect(evaluateMethod(ov, settings({ monthlyIncome: 8000 })).income).toBe(8000);
  });
});

describe('objetivos', () => {
  const goal: Goal = { id: '1', name: 'Viagem', target: 12000, saved: 2000, deadline: '2027-01', priority: 1 };
  it('quanto guardar por mês', () => {
    expect(monthlyNeeded(goal, new Date(2026, 0, 15))).toBe(833.33);
    expect(monthsToReach(goal, 1000)).toBe(10);
    expect(monthsToReach(goal, 0)).toBe(Infinity);
    expect(monthlyNeeded({ ...goal, deadline: '2020-01' }, new Date(2026, 0, 1))).toBe(10000); // prazo vencido: tudo agora
  });
  it('reserva de emergência = 6x essenciais', () => {
    const ov = overview([tx('2026-01-01', 'Aluguel', -2000, 'moradia'), tx('2026-01-02', 'Mercado', -1000, 'mercado')]);
    expect(emergencyTarget(ov)).toBe(18000);
  });
});

describe('organizador', () => {
  it('parcelas pendentes usam a parcela mais recente', () => {
    const p = pendingInstallments([
      tx('2026-01-10', 'MAGALU', -100, 'compras', { installment: '2/5' }),
      tx('2026-02-10', 'MAGALU', -100, 'compras', { installment: '3/5' }),
      tx('2026-02-11', 'TV', -50, 'compras', { installment: '10/10' }),
    ]);
    expect(p).toMatchObject({ monthly: 100, remaining: 200 });
  });

  it('plano automático completo com os dados de exemplo', () => {
    const s = sampleData(new Date(2026, 5, 15));
    const input = buildAdvisorInput(s.transactions, s.goals, settings(), new Date(2026, 5, 15));
    const plan = fallbackPlan(input);
    expect(plan.source).toBe('automatico');
    expect(plan.diagnosis).toContain('Renda considerada');
    expect(plan.alerts.some(a => a.includes('assinaturas'))).toBe(true);
    expect(plan.alerts.some(a => a.includes('parceladas'))).toBe(true);
    expect(plan.goalSuggestions[0].name).toBe('Reserva de emergência');
    const payload = advisorPayload(input, 'posso viajar?');
    // Só agregados: nenhuma lista de lançamentos vai para a IA
    expect(JSON.stringify(payload)).not.toContain('"transactions"');
    expect(payload.pergunta).toBe('posso viajar?');
  });
});

describe('dívidas pequenas', () => {
  it('IOF avulso não vira objetivo nem destino de "quitar dívidas"', () => {
    const txs: Transaction[] = [
      tx('2026-01-05', 'Salário', 5000, 'salario'),
      tx('2026-01-06', 'Restaurante', -2500, 'restaurantes'),
      tx('2026-01-07', 'IOF', -13, 'dividas'),
    ];
    const input = buildAdvisorInput(txs, [], settings(), new Date(2026, 1, 1));
    expect(input.reallocations.some(r => r.to.includes('dívidas'))).toBe(false);
    expect(fallbackPlan(input).goalSuggestions.some(g => g.name.includes('dívidas'))).toBe(false);
  });
});
