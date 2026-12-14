import { describe, expect, it } from 'vitest';
import { assistantContext, planChange, runReadTool } from './assistant';
import { handleCalls, trimHistory, userTurn, type Content } from './chatEngine';
import { cleanContents } from '../../server/chat';
import type { AppData, Transaction } from './types';

const tx = (id: string, date: string, amount: number, description: string, category: Transaction['category'], account = 'Itaú'): Transaction => ({ id, date, amount, description, category, account, source: 'pdf' });

const data: AppData = {
  version: 1,
  transactions: [
    tx('t1', '2026-11-05', 6000, 'Salário', 'salario'),
    tx('t2', '2026-11-10', -1800, 'Aluguel', 'moradia'),
    tx('t3', '2026-11-12', -60, 'iFood pizza', 'restaurantes', 'Nubank'),
    tx('t4', '2026-11-20', -45, 'IFOOD lanche', 'restaurantes', 'Nubank'),
    tx('t5', '2026-10-05', 6000, 'Salário', 'salario'),
  ],
  goals: [{ id: 'g1', name: 'Viagem', target: 5000, saved: 1000, deadline: '2027-06', priority: 2 }],
  settings: { method: '50-30-20', monthlyIncome: 0, envelopes: {}, payYourselfPct: 15 },
  rules: [],
  connections: [],
};

describe('ferramentas de leitura', () => {
  it('busca lançamentos sem diferenciar maiúsculas e soma', () => {
    const r = runReadTool('buscar_lancamentos', { texto: 'ifood' }, data) as any;
    expect(r.encontrados).toBe(2);
    expect(r.somaDosEncontrados).toBe(-105);
    expect(r.lancamentos[0]).toMatchObject({ id: 't4', conta: 'Nubank' });
  });
  it('filtra por mês, conta e tipo', () => {
    expect((runReadTool('buscar_lancamentos', { mes: '2026-10' }, data) as any).encontrados).toBe(1);
    expect((runReadTool('buscar_lancamentos', { conta: 'Nubank', tipo: 'saida' }, data) as any).encontrados).toBe(2);
    expect((runReadTool('buscar_lancamentos', { tipo: 'entrada' }, data) as any).encontrados).toBe(2);
  });
  it('limita a 40 itens', () => {
    const many = { ...data, transactions: Array.from({ length: 80 }, (_, i) => tx('x' + i, '2026-11-01', -1, 'Café', 'restaurantes')) };
    expect((runReadTool('buscar_lancamentos', { limite: 500 }, many) as any).lancamentos).toHaveLength(40);
  });
  it('resume, lista metas e orçamento', () => {
    expect((runReadTool('resumo_financeiro', {}, data) as any).receitaMediaMensal).toBe(6000);
    expect((runReadTool('resumo_financeiro', { mes: '2030-01' }, data) as any).aviso).toBeTruthy();
    expect((runReadTool('listar_metas', {}, data) as any).metas[0]).toMatchObject({ id: 'g1', progressoPct: 20 });
    expect((runReadTool('ver_orcamento', {}, data) as any).grupos.length).toBeGreaterThan(0);
  });
});

describe('alterações (só com confirmação)', () => {
  it('criar meta gera a ação e o texto de confirmação', () => {
    const p = planChange('criar_meta', { nome: 'Reserva de emergência', valor_alvo: 12000, prazo: '2027-12' }, data);
    expect('error' in p).toBe(false);
    if ('error' in p) return;
    expect(p.summary).toMatch(/Reserva de emergência/);
    expect(p.actions[0].type).toBe('upsertGoal');
  });
  it('recusa dados inválidos com motivo para a IA', () => {
    expect(planChange('criar_meta', { nome: 'X', valor_alvo: -5, prazo: '2027-01' }, data)).toHaveProperty('error');
    expect(planChange('editar_meta', { id: 'nao-existe', valor_alvo: 10 }, data)).toHaveProperty('error');
    expect(planChange('adicionar_lancamento', { data: '2026-02-30', descricao: 'x', valor: 10, tipo: 'saida' }, data)).toHaveProperty('error');
    expect(planChange('recategorizar', { id: 't3', categoria: 'inventada' }, data)).toHaveProperty('error');
    expect(planChange('configurar_orcamento', { pague_se_primeiro_pct: 90 }, data)).toHaveProperty('error');
    expect(planChange('ferramenta_x', {}, data)).toHaveProperty('error');
  });
  it('lançamento manual: saída negativa, entrada não vira gasto', () => {
    const out = planChange('adicionar_lancamento', { data: '2026-12-01', descricao: 'Feira', valor: 80, tipo: 'saida', categoria: 'mercado' }, data) as any;
    expect(out.actions[0].txs[0]).toMatchObject({ amount: -80, category: 'mercado', account: 'Manual', source: 'manual' });
    const inc = planChange('adicionar_lancamento', { data: '2026-12-01', descricao: 'Venda', valor: 200, tipo: 'entrada', categoria: 'mercado' }, data) as any;
    expect(inc.actions[0].txs[0]).toMatchObject({ amount: 200, category: 'renda_extra' });
  });
  it('aporte não deixa o guardado negativo', () => {
    const p = planChange('registrar_aporte', { id: 'g1', valor: -5000 }, data) as any;
    expect(p.actions[0].goal.saved).toBe(0);
  });
  it('excluir só o que existe', () => {
    const p = planChange('excluir_lancamentos', { ids: ['t3', 'nada'] }, data) as any;
    expect(p.actions[0].ids).toEqual(['t3']);
  });
  it('envelope 0 remove o limite', () => {
    const withEnv = { ...data, settings: { ...data.settings, envelopes: { mercado: 900 } } };
    const p = planChange('definir_envelope', { categoria: 'mercado', limite: 0 }, withEnv) as any;
    expect(p.actions[0].patch.envelopes).toEqual({});
  });
});

describe('motor da conversa', () => {
  it('leitura roda na hora, alteração espera confirmação, navegação abre a tela', () => {
    const opened: string[] = [];
    const r = handleCalls(
      [
        { name: 'listar_metas', args: {} },
        { name: 'criar_meta', args: { nome: 'Carro', valor_alvo: 30000, prazo: '2028-01' }, id: 'c2' },
        { name: 'abrir_tela', args: { tela: 'objetivos' } },
        { name: 'excluir_meta', args: { id: 'nao' } },
      ],
      { data, dispatch: () => {}, go: s => opened.push(s), context: () => '' },
    );
    expect(r.responses[0]?.response).toHaveProperty('metas');
    expect(r.responses[1]).toBeNull();
    expect(r.pending.map(p => p.index)).toEqual([1]);
    expect(opened).toEqual(['objetivos']);
    expect(r.responses[3]?.response).toHaveProperty('erro');
  });
  it('turno da pessoa junta respostas e texto, sem buracos', () => {
    const t = userTurn([{ name: 'a', response: { ok: 1 } }, null, { name: 'b', response: {} }], 'oi')!;
    expect(t.parts.map(p => (p.text ? 'texto' : p.functionResponse!.name))).toEqual(['a', 'b', 'texto']);
  });
  it('corta o histórico começando numa mensagem da pessoa', () => {
    const h: Content[] = [];
    for (let i = 0; i < 50; i++) {
      h.push({ role: 'user', parts: [{ text: 'p' + i }] });
      h.push({ role: 'model', parts: [{ functionCall: { name: 'listar_metas' } }] });
      h.push({ role: 'user', parts: [{ functionResponse: { name: 'listar_metas', response: {} } }] });
      h.push({ role: 'model', parts: [{ text: 'r' }] });
    }
    const t = trimHistory(h);
    expect(t.length).toBeLessThanOrEqual(60);
    expect(t[0].role).toBe('user');
    expect(t[0].parts[0].text).toBeDefined();
  });
  it('contexto curto avisa quando há dados de exemplo', () => {
    const ctx = assistantContext({ ...data, transactions: [{ ...data.transactions[0], source: 'exemplo' }] }, 'painel');
    expect(ctx).toMatch(/EXEMPLO/);
    expect(ctx.length).toBeLessThan(3000);
  });
});

describe('validação no servidor', () => {
  it('aceita conversa válida e guarda a assinatura do raciocínio', () => {
    const r = cleanContents([
      { role: 'user', parts: [{ text: 'oi' }] },
      { role: 'model', parts: [{ functionCall: { name: 'listar_metas', args: {} }, thoughtSignature: 'abc', resumo: 'local' }] },
      { role: 'user', parts: [{ functionResponse: { name: 'listar_metas', response: { metas: [] } } }] },
    ]);
    expect(r.error).toBeUndefined();
    expect(r.contents![1].parts[0]).toEqual({ thoughtSignature: 'abc', functionCall: { name: 'listar_metas', args: {} } });
  });
  it('recusa papéis e ferramentas desconhecidos e conversa terminando no modelo', () => {
    expect(cleanContents([{ role: 'system', parts: [{ text: 'x' }] }]).error).toBeTruthy();
    expect(cleanContents([{ role: 'user', parts: [{ text: 'oi' }] }, { role: 'model', parts: [{ text: 'olá' }] }]).error).toBeTruthy();
    const r = cleanContents([{ role: 'user', parts: [{ functionResponse: { name: 'apagar_servidor', response: {} } }, { text: 'oi' }] }]);
    expect(r.contents![0].parts).toEqual([{ text: 'oi' }]);
    expect(cleanContents('x').error).toBeTruthy();
    expect(cleanContents(Array.from({ length: 81 }, () => ({ role: 'user', parts: [{ text: 'a' }] }))).error).toBeTruthy();
  });
});
