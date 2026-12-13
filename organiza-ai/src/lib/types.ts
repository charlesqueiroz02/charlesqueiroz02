import type { CategoryId } from './categories.js';

/** Um lançamento. amount > 0 é entrada de dinheiro; amount < 0 é saída. */
export interface Transaction {
  id: string;
  /** AAAA-MM-DD */
  date: string;
  description: string;
  amount: number;
  category: CategoryId;
  /** De onde veio: "Extrato Itaú", "Fatura Nubank"… */
  account: string;
  source: 'pdf' | 'imagem' | 'csv' | 'manual' | 'exemplo';
  /** Parcela, quando a fatura informa (ex.: "3/10") */
  installment?: string;
}

export interface Goal {
  id: string;
  name: string;
  target: number;
  saved: number;
  /** AAAA-MM: mês em que quer atingir */
  deadline: string;
  /** 1 = mais importante */
  priority: number;
}

export type MethodId = '50-30-20' | '70-20-10' | 'envelopes' | 'base-zero' | 'pague-se-primeiro';

export interface Settings {
  method: MethodId;
  /** Renda mensal informada pelo usuário. 0 = usar a média das receitas importadas. */
  monthlyIncome: number;
  /** Limites mensais por categoria (método dos envelopes). */
  envelopes: Partial<Record<CategoryId, number>>;
  /** % da renda separada primeiro (método "pague-se primeiro"). */
  payYourselfPct: number;
}

/** Regra aprendida: quando a descrição contém `match`, usar `category`. */
export interface CategoryRule {
  match: string;
  category: CategoryId;
}

export interface AppData {
  version: 1;
  transactions: Transaction[];
  goals: Goal[];
  settings: Settings;
  rules: CategoryRule[];
}

/** Sugestão de realocação: tirar `amount` por mês de `from` e mandar para `to`. */
export interface Reallocation {
  from: string;
  to: string;
  amount: number;
  reason: string;
}

export interface AdvisorPlan {
  source: 'ia' | 'automatico';
  diagnosis: string;
  reallocations: Reallocation[];
  goalSuggestions: { name: string; target: number; monthly: number; why: string }[];
  alerts: string[];
  nextSteps: string[];
}
