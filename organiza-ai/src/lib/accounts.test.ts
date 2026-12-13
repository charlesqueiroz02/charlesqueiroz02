import { describe, expect, it } from 'vitest';
import { needsBackup } from './backup';
import { accountSummary } from './summary';
import type { Transaction } from './types';

const t = (date: string, amount: number, account: string, category: Transaction['category'] = 'mercado'): Transaction => ({ id: date + account + amount, date, description: 'x', amount, category, account, source: 'pdf' });

describe('resumo por conta', () => {
  const txs = [
    t('2026-09-05', 5000, 'Itaú conta', 'salario'),
    t('2026-09-10', -300, 'Itaú conta'),
    t('2026-09-15', -1200, 'Itaú conta', 'fatura'), // pagamento da fatura: não conta
    t('2026-11-05', 5000, 'Itaú conta', 'salario'),
    t('2026-10-02', -80, 'Nubank cartão'),
    t('2026-11-03', -90, 'Nubank cartão'),
    t('2026-10-20', -500, 'Inter conta', 'transferencia'),
  ];
  const s = accountSummary(txs);
  const by = (a: string) => s.find(x => x.account === a)!;

  it('soma entradas e saídas sem transferências nem fatura', () => {
    expect(by('Itaú conta')).toMatchObject({ count: 4, income: 10000, expense: 300, first: '2026-09-05', last: '2026-11-05' });
    expect(by('Inter conta')).toMatchObject({ income: 0, expense: 0 });
  });

  it('aponta meses faltando desde o início de cada conta', () => {
    expect(by('Itaú conta').missing).toEqual(['2026-10']);
    expect(by('Nubank cartão').missing).toEqual([]); // começou em outubro
    expect(by('Inter conta').missing).toEqual(['2026-11']);
  });

  it('ordena pelas contas com mais movimento', () => {
    expect(s[0].account).toBe('Itaú conta');
  });
});

describe('lembrete de backup', () => {
  const DAY = 86_400_000;
  const now = 100 * DAY;
  it('não lembra sem dados ou sem mudanças', () => {
    expect(needsBackup({ changedAt: now, backupAt: 0, snoozeUntil: 0 }, false, now)).toBe(false);
    expect(needsBackup({ changedAt: now - DAY, backupAt: now - 20 * DAY, snoozeUntil: 0 }, true, now)).toBe(true);
    expect(needsBackup({ changedAt: now - 30 * DAY, backupAt: now - 20 * DAY, snoozeUntil: 0 }, true, now)).toBe(false);
  });
  it('lembra logo se nunca houve backup', () => {
    expect(needsBackup({ changedAt: now, backupAt: 0, snoozeUntil: 0 }, true, now)).toBe(true);
  });
  it('espera 7 dias desde o último backup', () => {
    expect(needsBackup({ changedAt: now, backupAt: now - 6 * DAY, snoozeUntil: 0 }, true, now)).toBe(false);
    expect(needsBackup({ changedAt: now, backupAt: now - 7 * DAY, snoozeUntil: 0 }, true, now)).toBe(true);
  });
  it('respeita o "lembrar depois"', () => {
    expect(needsBackup({ changedAt: now, backupAt: 0, snoozeUntil: now + DAY }, true, now)).toBe(false);
  });
});
