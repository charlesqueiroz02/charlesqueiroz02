import { describe, expect, it } from 'vitest';
import { accountLabel, CLIENT_USER_ID_RE, ITEM_ID_RE, itemStatusLabel, mapPluggyCategory, mapPluggyTransactions, type PluggyAccount, type PluggyTransaction } from './openfinance';
import { prepareImport } from './openfinanceClient';
import type { Transaction } from './types';

const conta: PluggyAccount = { id: 'a1', type: 'BANK', subtype: 'CHECKING_ACCOUNT', name: 'Conta Corrente', number: '0001/12345-6' };
const cartao: PluggyAccount = { id: 'a2', type: 'CREDIT', subtype: 'CREDIT_CARD', name: 'Mastercard Black', number: '5678' };
const tx = (p: Partial<PluggyTransaction>): PluggyTransaction => ({ id: 't' + Math.random(), accountId: 'a1', date: '2026-11-05T00:00:00.000Z', description: 'X', amount: -10, type: 'DEBIT', status: 'POSTED', ...p });

describe('Open Finance (Pluggy)', () => {
  it('usa o type para o sinal, na conta e no cartão', () => {
    const out = mapPluggyTransactions('Banco Teste', [conta, cartao], [
      tx({ amount: -50, type: 'DEBIT', description: 'PIX enviado' }),
      tx({ amount: 3000, type: 'CREDIT', description: 'Salário', category: 'Salary' }),
      tx({ accountId: 'a2', amount: 120, type: 'DEBIT', description: 'Supermercado' }),
      tx({ accountId: 'a2', amount: -200, type: 'CREDIT', description: 'Pagamento recebido', category: 'Credit card payment' }),
    ]);
    expect(out.map(t => t.amount)).toEqual([-50, 3000, -120, 200]);
    expect(out[0].date).toBe('2026-11-05');
    expect(out[3].category).toBe('fatura');
  });

  it('sem type: conta mantém o sinal, cartão inverte', () => {
    const out = mapPluggyTransactions('B', [conta, cartao], [tx({ type: null, amount: -30 }), tx({ accountId: 'a2', type: null, amount: 80 })]);
    expect(out.map(t => t.amount)).toEqual([-30, -80]);
  });

  it('ignora pendentes, conta desconhecida e valor zero', () => {
    const out = mapPluggyTransactions('B', [conta], [tx({ status: 'PENDING' }), tx({ accountId: 'zz' }), tx({ amount: 0 }), tx({})]);
    expect(out).toHaveLength(1);
  });

  it('traz a parcela do cartão', () => {
    const [t] = mapPluggyTransactions('B', [cartao], [tx({ accountId: 'a2', amount: 100, creditCardMetadata: { installmentNumber: 3, totalInstallments: 10 } })]);
    expect(t.installment).toBe('3/10');
  });

  it('mapeia categorias da Pluggy sem falsos positivos', () => {
    expect(mapPluggyCategory('Groceries')).toBe('mercado');
    expect(mapPluggyCategory('Taxi and ride-hailing')).toBe('transporte');
    expect(mapPluggyCategory('Gas stations')).toBe('transporte');
    expect(mapPluggyCategory('Electricity')).toBe('contas');
    expect(mapPluggyCategory('Rent')).toBe('moradia');
    expect(mapPluggyCategory('Pharmacy')).toBe('saude');
    expect(mapPluggyCategory('Video streaming')).toBe('assinaturas');
    expect(mapPluggyCategory('Interests charged')).toBe('dividas');
    expect(mapPluggyCategory('Tax on financial operations')).toBe('impostos');
    expect(mapPluggyCategory('Same person transfer - PIX')).toBe('transferencia');
    expect(mapPluggyCategory('Transfer - PIX')).toBeUndefined();
    expect(mapPluggyCategory(null)).toBeUndefined();
  });

  it('dá nomes legíveis às contas', () => {
    expect(accountLabel('Nubank', cartao)).toBe('Nubank · Mastercard Black');
    expect(accountLabel('Itaú', { ...conta, name: 'Itaú', marketingName: null })).toBe('Itaú · Conta final 3456');
  });

  it('valida ids', () => {
    expect(ITEM_ID_RE.test('3f2b8c1e-1234-4abc-9def-0123456789ab')).toBe(true);
    expect(ITEM_ID_RE.test('../items')).toBe(false);
    expect(CLIENT_USER_ID_RE.test('oa_' + 'a'.repeat(48))).toBe(true);
    expect(CLIENT_USER_ID_RE.test('curto')).toBe(false);
  });

  it('status em português', () => {
    expect(itemStatusLabel('UPDATED').tone).toBe('good');
    expect(itemStatusLabel('LOGIN_ERROR').tone).toBe('bad');
  });

  it('não importa de novo o que já veio do banco e marca duplicados de PDF', () => {
    const existing: Transaction[] = [
      { id: '1', date: '2026-11-05', description: 'Padaria Pão Bom', amount: -12.5, category: 'restaurantes', account: 'Fatura', source: 'pdf' },
      { id: '2', date: '2026-11-06', description: 'Netflix', amount: -55.9, category: 'assinaturas', account: 'B · Conta', source: 'openfinance', externalId: 'ja' },
    ];
    const incoming = mapPluggyTransactions('B', [conta], [
      tx({ id: 'ja', date: '2026-11-06', description: 'Netflix', amount: -55.9 }),
      tx({ id: 'n1', date: '2026-11-05', description: 'Padaria Pão Bom', amount: -12.5 }),
      tx({ id: 'n2', date: '2026-11-07', description: 'Uber trip', amount: -23 }),
    ]);
    const r = prepareImport(incoming, existing, [{ match: 'uber', category: 'lazer' }]);
    expect(r.skipped).toBe(1);
    expect(r.txs.map(t => [t.externalId, t.duplicate, t.source])).toEqual([
      ['n1', true, 'openfinance'],
      ['n2', false, 'openfinance'],
    ]);
    expect(r.txs[1].category).toBe('lazer'); // regra do usuário vence
  });
});
