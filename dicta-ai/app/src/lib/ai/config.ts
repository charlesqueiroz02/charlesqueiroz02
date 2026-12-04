/**
 * Configuração da IA compartilhada com o teclado Android: dicta-ai/shared/ai-config.json.
 * O mesmo arquivo vai dentro do APK e é lido pelo AiConfig.java — mude lá, não aqui.
 */
import raw from '../../../../shared/ai-config.json';

type Level = { low: string; mid: string; high: string };

export interface AiConfig {
  systemPrompt: string;
  autoModels: string[];
  retiredModelPattern: string;
  unavailableErrorPattern: string;
  tone: Level;
  length: Level;
  /** Guia de cada estilo; "default" vale para estilos sem texto próprio */
  styles: Record<string, string>;
  dictionaryLine: string;
}

export const AI_CONFIG: AiConfig = raw;

/** Nível 1–5 da preferência → texto do nível (1–2 baixo, 3 médio, 4–5 alto) */
export const levelText = (level: Level, value: number) => (value <= 2 ? level.low : value >= 4 ? level.high : level.mid);
