import { describe, it, expect } from 'vitest';
import { validateProfileUpdates } from '../profile';

describe('validação do perfil', () => {
  it('aceita alterações válidas', () => {
    expect(validateProfileUpdates({ name: 'Ana Souza', monthlyContribution: 1500, defaultMarginOfSafety: 20 })).toBeNull();
  });
  it('recusa nome vazio ou curto (antes era aceito)', () => {
    expect(validateProfileUpdates({ name: '  ' })).toMatch(/nome/);
    expect(validateProfileUpdates({ name: 'Al' })).toMatch(/nome/);
  });
  it('recusa valores negativos ou fora da faixa', () => {
    expect(validateProfileUpdates({ monthlyContribution: -10 })).toMatch(/positivos/);
    expect(validateProfileUpdates({ monthlyDividendGoal: NaN })).toMatch(/positivos/);
    expect(validateProfileUpdates({ defaultMarginOfSafety: 90 })).toMatch(/margem/);
  });
});
