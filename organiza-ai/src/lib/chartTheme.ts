import { useResolvedTheme } from './theme.js';

/**
 * Cores dos gráficos nos dois temas, alinhadas à skill UI UX Pro Max
 * ("Personal Finance Tracker": azul de confiança, verde de lucro e cores de destaque):
 * 1 azul (receitas, essenciais) · 2 laranja (despesas, estilo de vida) · 3 verde (futuro).
 * Paleta categórica validada para daltonismo e contraste nos dois temas (ordem fixa:
 * não reordene). O laranja escuro (#EA580C) foi escolhido porque o #F97316 fica claro
 * demais no fundo escuro.
 * Mesmo com contraste ≥ 3:1, todo gráfico mostra os valores em legenda, rótulo ou
 * tabela: a informação nunca depende só da cor.
 */
export const CHART = {
  light: {
    series: ['#2563EB', '#EA580C', '#059669'],
    ink: '#0f172a',
    muted: '#475569',
    grid: '#e2e8f0',
    surface: '#ffffff',
    cursor: 'rgba(15,23,42,0.05)',
  },
  dark: {
    series: ['#3B82F6', '#EA580C', '#10B981'],
    ink: '#f8fafc',
    muted: '#94a3b8',
    grid: '#26304a',
    surface: '#192134',
    cursor: 'rgba(248,250,252,0.06)',
  },
} as const;

export type ChartColors = (typeof CHART)['light'] | (typeof CHART)['dark'];

export const useChartColors = (): ChartColors => CHART[useResolvedTheme()];
