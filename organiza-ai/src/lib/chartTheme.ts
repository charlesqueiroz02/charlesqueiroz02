import { useResolvedTheme } from './theme.js';

/**
 * Cores dos gráficos nos dois temas. Paleta categórica validada para daltonismo
 * (ordem fixa: não reordene). No escuro, os mesmos tons ajustados para fundo escuro.
 * As cores 2 e 3 têm contraste baixo sobre o branco: por isso todo gráfico mostra
 * os valores em legenda, rótulo ou tabela, nunca só pela cor.
 */
export const CHART = {
  light: {
    series: ['#257de0', '#f47230', '#00b894'],
    ink: '#1d2a2f',
    muted: '#5d6a70',
    grid: '#ebe8e0',
    surface: '#ffffff',
    cursor: 'rgba(29,42,47,0.06)',
  },
  dark: {
    series: ['#338ced', '#e76624', '#00a888'],
    ink: '#e6ece9',
    muted: '#9aa8a3',
    grid: '#26312d',
    surface: '#18221f',
    cursor: 'rgba(230,236,233,0.06)',
  },
} as const;

export type ChartColors = (typeof CHART)['light'] | (typeof CHART)['dark'];

export const useChartColors = (): ChartColors => CHART[useResolvedTheme()];
