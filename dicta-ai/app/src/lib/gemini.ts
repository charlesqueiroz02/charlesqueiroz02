/**
 * Ações de IA do Dicta: transcrever e refinar a fala e aplicar comandos de edição.
 * A chamada à API está em ai/client.ts; o formato da resposta é validado em ai/response.ts.
 */
import { DictationMode } from '../types';
import { callGemini } from './ai/client';
import { dictLine, getModeGuideline } from './ai/prompts';
import { asText, asTextList, parseObject } from './ai/response';

export interface AIContext {
  apiKey: string;
  model?: string;
  mode: DictationMode;
  formality: number;
  brevity: number;
  language: string;
  dictionary: string[];
  customInstruction?: string;
}

export interface TranscribeResult {
  rawTranscript: string;
  refinedText: string;
  detectedLanguage: string;
  fillerWordsRemoved: string[];
}

export async function transcribeAudio(base64: string, mimeType: string, ctx: AIContext): Promise<TranscribeResult> {
  const lang =
    ctx.language && ctx.language !== 'auto'
      ? `The speech is in ${ctx.language}. Keep this language.`
      : 'Detect the spoken language automatically.';
  const prompt = `Transcribe this audio with extreme accuracy, then rewrite it.
${lang}
${dictLine(ctx.dictionary)}
Style: ${ctx.mode} — ${getModeGuideline(ctx.mode, ctx.formality, ctx.brevity)}
${ctx.customInstruction ? `Extra user instruction: ${ctx.customInstruction}` : ''}
If the audio has no intelligible speech, return empty strings.
Respond ONLY with JSON:
{"rawTranscript":"literal transcription","refinedText":"final polished text","detectedLanguage":"e.g. Português (pt-BR)","fillerWordsRemoved":["..."]}`;

  const text = await callGemini({
    apiKey: ctx.apiKey,
    model: ctx.model,
    parts: [{ inlineData: { mimeType, data: base64 } }, { text: prompt }],
  });
  const o = parseObject(text);
  if (!o) return { rawTranscript: text, refinedText: text, detectedLanguage: 'auto', fillerWordsRemoved: [] };
  return {
    rawTranscript: asText(o.rawTranscript),
    refinedText: asText(o.refinedText),
    detectedLanguage: asText(o.detectedLanguage, 'auto'),
    fillerWordsRemoved: asTextList(o.fillerWordsRemoved),
  };
}

export interface RefineResult {
  refinedText: string;
  fillerWordsRemoved: string[];
  detectedLanguage?: string;
}

export async function refineText(raw: string, ctx: AIContext): Promise<RefineResult> {
  const lang = ctx.language && ctx.language !== 'auto' ? `Output language: ${ctx.language}.` : 'Keep the original language.';
  const prompt = `Polish this raw spoken transcript into pristine written text.
Raw transcript:
"""${raw}"""
Style: ${ctx.mode} — ${getModeGuideline(ctx.mode, ctx.formality, ctx.brevity)}
${ctx.customInstruction ? `Extra user instruction: ${ctx.customInstruction}` : ''}
${dictLine(ctx.dictionary)}
${lang}
Respond ONLY with JSON: {"refinedText":"...","fillerWordsRemoved":["..."],"detectedLanguage":"..."}`;
  const text = await callGemini({ apiKey: ctx.apiKey, model: ctx.model, parts: [{ text: prompt }] });
  const o = parseObject(text);
  if (!o) return { refinedText: text, fillerWordsRemoved: [], detectedLanguage: undefined };
  return {
    refinedText: asText(o.refinedText),
    fillerWordsRemoved: asTextList(o.fillerWordsRemoved),
    detectedLanguage: typeof o.detectedLanguage === 'string' ? o.detectedLanguage : undefined,
  };
}

export async function applyVoiceCommand(current: string, command: string, ctx: AIContext): Promise<string> {
  const prompt = `Apply this edit instruction to the text.
Text:
"""${current}"""
Instruction:
"""${command}"""
${dictLine(ctx.dictionary)}
Keep the same language unless asked to translate.
Respond ONLY with JSON: {"updatedText":"...","actionApplied":"short description"}`;
  const text = await callGemini({ apiKey: ctx.apiKey, model: ctx.model, parts: [{ text: prompt }] });
  const o = parseObject(text);
  return o ? asText(o.updatedText) : text;
}

/** Comando de edição falado: a IA ouve o áudio da instrução e aplica no texto */
export async function applyVoiceCommandAudio(current: string, base64: string, mimeType: string, ctx: AIContext): Promise<{ updatedText: string; command: string }> {
  const prompt = `The attached audio contains a spoken EDIT INSTRUCTION (not content). Understand it and apply it to the text below.
Text:
"""${current}"""
${dictLine(ctx.dictionary)}
Keep the same language unless asked to translate.
Respond ONLY with JSON: {"command":"the instruction you heard","updatedText":"..."}`;
  const text = await callGemini({
    apiKey: ctx.apiKey,
    model: ctx.model,
    parts: [{ inlineData: { mimeType, data: base64 } }, { text: prompt }],
  });
  const o = parseObject(text);
  if (!o) return { updatedText: current, command: '' };
  return { command: asText(o.command), updatedText: asText(o.updatedText) };
}
