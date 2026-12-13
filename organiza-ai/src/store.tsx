import { createContext, useContext, useEffect, useMemo, useReducer, useRef, type ReactNode } from 'react';
import { markChanged, requestPersistence } from './lib/backup';
import type { CategoryId } from './lib/categories';
import { learnRule, merchantKey } from './lib/categorize';
import type { AppData, BankConnection, Goal, Settings, Transaction } from './lib/types';

/**
 * Todos os dados ficam SÓ neste aparelho (localStorage). Nada é salvo no servidor.
 * O arquivo enviado para leitura vai para a IA e é descartado logo depois.
 */
const KEY = 'organiza-ai:v1';

export const DEFAULT_SETTINGS: Settings = { method: '50-30-20', monthlyIncome: 0, envelopes: {}, payYourselfPct: 15 };
const EMPTY: AppData = { version: 1, transactions: [], goals: [], settings: DEFAULT_SETTINGS, rules: [], connections: [] };

export function loadData(): AppData {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return EMPTY;
    const d = JSON.parse(raw) as Partial<AppData>;
    return {
      version: 1,
      transactions: Array.isArray(d.transactions) ? d.transactions : [],
      goals: Array.isArray(d.goals) ? d.goals : [],
      settings: { ...DEFAULT_SETTINGS, ...(d.settings ?? {}) },
      rules: Array.isArray(d.rules) ? d.rules : [],
      connections: Array.isArray(d.connections) ? d.connections : [],
    };
  } catch {
    return EMPTY;
  }
}

type Action =
  | { type: 'addTransactions'; txs: Transaction[] }
  | { type: 'updateTransaction'; id: string; patch: Partial<Transaction> }
  /** Muda a categoria, aprende a regra e aplica a todos os lançamentos do mesmo estabelecimento */
  | { type: 'recategorize'; id: string; category: CategoryId; applyToSimilar: boolean }
  | { type: 'deleteTransactions'; ids: string[] }
  | { type: 'upsertGoal'; goal: Goal }
  | { type: 'deleteGoal'; id: string }
  | { type: 'settings'; patch: Partial<Settings> }
  | { type: 'upsertConnection'; connection: BankConnection }
  | { type: 'removeConnection'; itemId: string }
  | { type: 'replaceAll'; data: AppData }
  | { type: 'clear' };

function reducer(state: AppData, a: Action): AppData {
  switch (a.type) {
    case 'addTransactions':
      return { ...state, transactions: [...state.transactions, ...a.txs].sort((x, y) => y.date.localeCompare(x.date)) };
    case 'updateTransaction':
      return { ...state, transactions: state.transactions.map(t => (t.id === a.id ? { ...t, ...a.patch } : t)) };
    case 'recategorize': {
      const target = state.transactions.find(t => t.id === a.id);
      if (!target) return state;
      const key = merchantKey(target.description);
      const same = (t: Transaction) => t.id === a.id || (a.applyToSimilar && key.length >= 3 && merchantKey(t.description) === key && Math.sign(t.amount) === Math.sign(target.amount));
      return {
        ...state,
        rules: a.applyToSimilar ? learnRule(state.rules, target.description, a.category) : state.rules,
        transactions: state.transactions.map(t => (same(t) ? { ...t, category: a.category } : t)),
      };
    }
    case 'deleteTransactions': {
      const ids = new Set(a.ids);
      return { ...state, transactions: state.transactions.filter(t => !ids.has(t.id)) };
    }
    case 'upsertGoal':
      return { ...state, goals: state.goals.some(g => g.id === a.goal.id) ? state.goals.map(g => (g.id === a.goal.id ? a.goal : g)) : [...state.goals, a.goal] };
    case 'deleteGoal':
      return { ...state, goals: state.goals.filter(g => g.id !== a.id) };
    case 'settings':
      return { ...state, settings: { ...state.settings, ...a.patch } };
    case 'upsertConnection': {
      const exists = state.connections.some(c => c.itemId === a.connection.itemId);
      return {
        ...state,
        connections: exists ? state.connections.map(c => (c.itemId === a.connection.itemId ? { ...c, ...a.connection } : c)) : [...state.connections, a.connection],
      };
    }
    case 'removeConnection':
      return { ...state, connections: state.connections.filter(c => c.itemId !== a.itemId) };
    case 'replaceAll':
      return a.data;
    case 'clear':
      return EMPTY;
  }
}

const Ctx = createContext<{ data: AppData; dispatch: (a: Action) => void } | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [data, dispatch] = useReducer(reducer, undefined, loadData);
  const first = useRef(true);
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(data));
    } catch {
      console.warn('Não foi possível salvar no aparelho (armazenamento cheio?)');
    }
    // A carga inicial não é alteração; o resto conta para o lembrete de backup
    if (first.current) first.current = false;
    else markChanged();
    // Com dados de verdade, pede ao navegador para não apagá-los sozinho
    if (data.transactions.some(t => t.source !== 'exemplo')) requestPersistence();
  }, [data]);
  const value = useMemo(() => ({ data, dispatch }), [data]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useStore fora do StoreProvider');
  return v;
}
