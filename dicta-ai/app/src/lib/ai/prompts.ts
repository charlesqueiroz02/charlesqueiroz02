/** Textos enviados à IA: instruções gerais, guia de cada estilo e dicionário (de ai-config.json). */
import { AI_CONFIG, levelText } from './config';

export const SYSTEM_PROMPT = AI_CONFIG.systemPrompt;

export function getModeGuideline(mode: string, formality = 3, brevity = 3): string {
  const template = AI_CONFIG.styles[mode] ?? AI_CONFIG.styles.default;
  return template
    .replace('{tone}', levelText(AI_CONFIG.tone, formality))
    .replace('{length}', levelText(AI_CONFIG.length, brevity));
}

export const dictLine = (d: string[]) => (d.length ? AI_CONFIG.dictionaryLine.replace('{terms}', d.join(', ')) : '');
