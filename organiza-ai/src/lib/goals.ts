import { currentMonth, monthsBetween, round2 } from './format.js';
import type { Overview } from './summary.js';
import type { Goal } from './types.js';

/** Meses que faltam até o prazo (mínimo 1). */
export function monthsLeft(goal: Goal, now = new Date()): number {
  return Math.max(1, monthsBetween(currentMonth(now), goal.deadline));
}

/** Quanto guardar por mês para chegar no prazo. */
export function monthlyNeeded(goal: Goal, now = new Date()): number {
  return round2(Math.max(0, goal.target - goal.saved) / monthsLeft(goal, now));
}

export const progress = (goal: Goal) => (goal.target > 0 ? Math.min(100, (goal.saved / goal.target) * 100) : 0);

/** Meses para chegar ao alvo guardando `monthly` por mês (Infinity se não guardar nada). */
export function monthsToReach(goal: Goal, monthly: number): number {
  const missing = goal.target - goal.saved;
  if (missing <= 0) return 0;
  if (monthly <= 0) return Infinity;
  return Math.ceil(missing / monthly);
}

/**
 * Reserva de emergência: 6 meses dos gastos essenciais (referência comum no Brasil
 * para quem tem renda fixa; autônomos costumam mirar 12).
 */
export function emergencyTarget(ov: Overview, months = 6): number {
  const base = ov.avgByBucket.essencial + (ov.avgByCategory.dividas ?? 0);
  return Math.ceil((base * months) / 100) * 100;
}

const EMERGENCY = /reserva|emerg/i;
export const isEmergencyGoal = (g: Goal) => EMERGENCY.test(g.name);

/** Objetivos por ordem de importância e, no empate, prazo mais próximo. */
export function sortGoals(goals: Goal[]): Goal[] {
  return [...goals].sort((a, b) => a.priority - b.priority || a.deadline.localeCompare(b.deadline));
}
