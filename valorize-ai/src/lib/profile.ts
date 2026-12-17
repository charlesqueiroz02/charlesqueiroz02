import type { UserProfile } from '../types';

/**
 * Valida as alterações do perfil (antes dava para salvar nome vazio ou números negativos).
 * Devolve a mensagem de erro, ou null se estiver tudo certo.
 */
export function validateProfileUpdates(u: Partial<UserProfile>): string | null {
  if (u.name !== undefined && u.name.trim().length < 3) return 'O nome precisa ter no mínimo 3 caracteres.';
  const nonNegative: (keyof UserProfile)[] = ['monthlyContribution', 'monthlyDividendGoal'];
  for (const k of nonNegative) {
    const v = u[k];
    if (v !== undefined && (typeof v !== 'number' || !Number.isFinite(v) || v < 0)) return 'Aporte e meta de renda precisam ser valores positivos.';
  }
  if (u.defaultMarginOfSafety !== undefined && !(u.defaultMarginOfSafety >= 0 && u.defaultMarginOfSafety <= 60)) {
    return 'A margem de segurança deve ficar entre 0% e 60%.';
  }
  if (u.defaultMinYield !== undefined && !(u.defaultMinYield >= 1 && u.defaultMinYield <= 20)) {
    return 'O yield mínimo deve ficar entre 1% e 20%.';
  }
  return null;
}
