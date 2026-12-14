import express, { Request, Response } from 'express';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import dotenv from 'dotenv';
import { CATEGORIES, CATEGORY_IDS } from '../src/lib/categories.js';
import { sanitize, type RawTx } from '../src/lib/transactions.js';
import { cleanApiKey, classifyAiError, redactSecrets, suggestedModel, type AiReason } from '../src/lib/aiStatus.js';
import { rateLimit, securityHeaders, cleanText } from './security.js';
import { openFinanceEnabled, openFinanceSandbox, registerOpenFinance } from './openfinance.js';
import { cleanContents, cleanModelParts, FUNCTION_DECLARATIONS } from './chat.js';
import { assistantSystemPrompt } from '../src/lib/assistantTools.js';

dotenv.config();

export const IS_SERVERLESS = !!(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
// Ler um extrato longo pode levar mais tempo; o vercel.json libera até 60 s para a função.
const T = IS_SERVERLESS ? { extract: 52_000, advisor: 25_000, chat: 40_000 } : { extract: 90_000, advisor: 40_000, chat: 60_000 };

/** Tamanho máximo do arquivo (a Vercel aceita no máximo 4,5 MB por requisição; em base64 o arquivo cresce ~33%). */
export const MAX_FILE_BYTES = 3 * 1024 * 1024;
const ACCEPTED_MIME = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];

export const apiApp = express();
const app = apiApp;

// Na Vercel, /api/extract chega como /api?__path=extract (uma função só). Restaura o caminho.
app.use((req, _res, next) => {
  const url = new URL(req.url, 'http://local');
  const original = url.searchParams.get('__path');
  if (original !== null) {
    url.searchParams.delete('__path');
    const rest = url.searchParams.toString();
    req.url = '/api/' + original.replace(/^\/+/, '') + (rest ? `?${rest}` : '');
  }
  next();
});

app.use('/api', securityHeaders);
app.use('/api/extract', express.json({ limit: '4.4mb' }));
app.use('/api/chat', express.json({ limit: '300kb' }));
app.use('/api', express.json({ limit: '64kb' }));
app.use('/api/extract', rateLimit({ windowMs: 10 * 60_000, max: 20, message: 'Muitos arquivos em pouco tempo. Aguarde alguns minutos e tente de novo.' }));
app.use('/api/chat', rateLimit({ windowMs: 10 * 60_000, max: 60, message: 'Muitas mensagens em pouco tempo. Aguarde alguns minutos.' }));
app.use('/api/advisor', rateLimit({ windowMs: 10 * 60_000, max: 15, message: 'Limite de consultas ao organizador atingido. Tente em alguns minutos.' }));

const apiKey = cleanApiKey(process.env.GEMINI_API_KEY);
const GEMINI_MODEL = cleanApiKey(process.env.GEMINI_MODEL) || 'gemini-3.8-flash';
// O 2.5 Flash não é mais liberado para chaves novas; o Google indica o 3.5 Flash-Lite no lugar.
const FALLBACK_MODELS = ['gemini-3.8-flash', 'gemini-3.5-flash-lite'];
/** Modelos que estouraram o tempo recentemente vão para o fim da fila por 10 min. */
const slowUntil = new Map<string, number>();
let workingModel: string | null = null;
const ai = new GoogleGenAI({ apiKey });

type Contents = Parameters<typeof ai.models.generateContent>[0]['contents'];

/**
 * Ler um extrato é transcrição, não raciocínio. Sem limitar o "pensamento", os modelos
 * novos chegam a gastar o tempo todo da função antes de responder.
 * Gemini 3+ usa thinkingLevel; o 2.5 usa thinkingBudget (0 = desligado no Flash).
 */
export function thinkingFor(model: string) {
  if (/^gemini-2\.5-flash/.test(model)) return { thinkingBudget: 0 };
  if (/^gemini-2\.5-pro/.test(model)) return { thinkingBudget: 128 };
  if (/^gemini-[3-9]/.test(model)) return { thinkingLevel: ThinkingLevel.LOW };
  return undefined;
}

/**
 * Chama o Gemini pedindo JSON no formato do schema. Tenta modelos reservas se o
 * configurado não existir para a chave. Nunca devolve a chave em mensagens de erro.
 */
type GenConfig = NonNullable<Parameters<typeof ai.models.generateContent>[0]['config']>;
type GenResponse = Awaited<ReturnType<typeof ai.models.generateContent>>;
type GenResult = { ok: boolean; response?: GenResponse; reason?: AiReason; detail?: string; model: string };

/**
 * Chama o Gemini com modelos reserva: troca de modelo se o configurado não existir,
 * estiver lento ou sobrecarregado. `prefer` põe um modelo na frente (o chat mantém o mesmo
 * modelo durante a conversa). Nunca devolve a chave em mensagens de erro.
 */
async function callGemini(contents: Contents, config: GenConfig, timeoutMs: number, prefer?: string): Promise<GenResult> {
  if (!apiKey) return { ok: false, reason: 'sem_chave', detail: '', model: GEMINI_MODEL };
  const now = Date.now();
  const isSlow = (m: string) => (slowUntil.get(m) ?? 0) > now;
  const models = Array.from(new Set([prefer, workingModel, GEMINI_MODEL, ...FALLBACK_MODELS].filter(Boolean) as string[]))
    .sort((a, b) => (a === prefer ? -1 : b === prefer ? 1 : Number(isSlow(a)) - Number(isSlow(b))));
  let retriedBusy = false;
  const deadline = Date.now() + timeoutMs;
  let reason: AiReason = 'outro';
  let detail = '';
  let model = GEMINI_MODEL;
  const plainConfig = new Set<string>();
  for (let i = 0; i < models.length && i < 6; i++) {
    model = models[i];
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      // Se ainda houver modelo reserva, o primeiro não pode gastar todo o tempo
      const remaining = deadline - Date.now();
      const left = Math.max(2000, i < models.length - 1 && remaining > 30_000 ? Math.round(remaining * 0.6) : remaining);
      const timeout = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('Timeout waiting for model response')), left); });
      const response = await Promise.race([
        ai.models.generateContent({ model, contents, config: { ...config, thinkingConfig: plainConfig.has(model) ? undefined : thinkingFor(model) } }),
        timeout,
      ]);
      workingModel = model;
      return { ok: true, response, model };
    } catch (err: any) {
      const msg = String(err?.message || err || '');
      reason = classifyAiError(msg, Number(err?.status) || undefined);
      detail = redactSecrets(msg);
      console.log(`Gemini falhou (modelo ${model}, motivo ${reason}): ${detail}`);
      // Modelo que não aceita o ajuste de "pensamento": repete sem ele
      if (/thinking/i.test(msg) && !plainConfig.has(model)) {
        plainConfig.add(model);
        i--;
        continue;
      }
      // Modelo lento demais: tenta o próximo, se ainda houver tempo
      if (reason === 'tempo') slowUntil.set(model, Date.now() + 10 * 60_000);
      if (reason === 'tempo' && deadline - Date.now() > 12_000) {
        if (workingModel === model) workingModel = null;
        continue;
      }
      // Sobrecarga do Google: tenta o próximo modelo; no último, espera um pouco e tenta mais uma vez
      if (reason === 'ocupado' && deadline - Date.now() > 8_000) {
        if (i < models.length - 1) continue;
        if (!retriedBusy) {
          retriedBusy = true;
          await new Promise(r => setTimeout(r, 1500));
          i--;
          continue;
        }
      }
      if (reason !== 'modelo') break;
      if (workingModel === model) workingModel = null;
      const hint = suggestedModel(msg);
      if (hint && !models.includes(hint)) models.splice(i + 1, 0, hint);
    } finally {
      clearTimeout(timer);
    }
  }
  return { ok: false, reason, detail, model };
}

/** Pede JSON no formato do schema (leitura de extratos e plano do organizador). */
type AskResult = { ok: boolean; data?: any; reason?: AiReason; detail?: string; model: string };

async function askGemini(contents: Contents, schema: object, timeoutMs: number, temperature = 0.1): Promise<AskResult> {
  const r = await callGemini(contents, { responseMimeType: 'application/json', responseJsonSchema: schema, temperature, maxOutputTokens: 32_768 }, timeoutMs);
  if (!r.ok) return { ok: false, reason: r.reason, detail: r.detail, model: r.model };
  const { response, model } = r;
  const text = (response?.text || '').trim();
  if (!text) {
    return { ok: false, reason: response?.promptFeedback?.blockReason ? 'bloqueado' : 'vazio', detail: String(response?.candidates?.[0]?.finishReason || ''), model };
  }
  try {
    return { ok: true, data: JSON.parse(text), model };
  } catch {
    const detail = response?.candidates?.[0]?.finishReason === 'MAX_TOKENS' ? 'Arquivo longo demais para uma leitura: envie menos páginas por vez.' : 'A IA devolveu um formato inválido.';
    return { ok: false, reason: 'vazio', detail, model };
  }
}

// ---------------------------------------------------------------------------
// 1) Leitura de extratos e faturas (PDF ou foto)
// ---------------------------------------------------------------------------

const EXTRACT_SCHEMA = {
  type: 'object',
  properties: {
    documentType: { type: 'string', enum: ['extrato', 'fatura', 'outro'] },
    institution: { type: 'string', description: 'Nome do banco ou emissor do cartão, se aparecer' },
    transactions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          date: { type: 'string', description: 'AAAA-MM-DD' },
          description: { type: 'string' },
          amount: { type: 'number', description: 'Negativo = saída de dinheiro; positivo = entrada' },
          category: { type: 'string', enum: CATEGORY_IDS },
          installment: { type: 'string', description: 'Parcela no formato N/T, se houver' },
        },
        required: ['date', 'description', 'amount', 'category'],
      },
    },
  },
  required: ['documentType', 'transactions'],
};

const CATEGORY_GUIDE = CATEGORIES.map(c => `- ${c.id}: ${c.label}`).join('\n');

export function extractPrompt(today: string, hint: string) {
  return `Você é um organizador financeiro pessoal brasileiro. Leia o documento anexo (extrato bancário ou fatura de cartão de crédito) e liste TODOS os lançamentos.

Regras:
1. date no formato AAAA-MM-DD. Faturas costumam mostrar só dia/mês: deduza o ano pelo período ou vencimento da fatura. Hoje é ${today}; não invente datas futuras.
2. amount NEGATIVO para saída de dinheiro (compras, débitos, pagamentos, PIX enviado, tarifas) e POSITIVO para entrada (salário, PIX recebido, estornos, créditos).
   Em FATURA de cartão as compras aparecem como valores positivos: converta para NEGATIVO. Estornos e créditos da fatura ficam POSITIVOS.
3. "Pagamento de fatura" / "Pagamento recebido" use a categoria fatura. Transferência entre contas do mesmo titular e resgates use transferencia. Isso evita contar o mesmo gasto duas vezes.
4. Juros, IOF, multa, encargos, rotativo e anuidade: categoria dividas. Aplicações em CDB, Tesouro, poupança etc.: investimentos.
5. NÃO inclua saldos, totais, limites, "saldo anterior", resumos ou linhas de cabeçalho. Só lançamentos reais.
6. Se houver parcela (ex.: "PARC 03/10", "3 de 10"), coloque em installment como "3/10".
7. description: o texto do lançamento como aparece, sem o número da parcela.
8. Valores no formato brasileiro (1.234,56) devem virar número (1234.56).

Categorias possíveis:
${CATEGORY_GUIDE}
${hint ? `\nObservação do usuário sobre o arquivo: ${hint}` : ''}`;
}

app.post('/api/extract', async (req: Request, res: Response) => {
  try {
    const { fileBase64, mimeType, account } = req.body ?? {};
    const hint = cleanText(req.body?.hint, 200);
    if (typeof fileBase64 !== 'string' || !fileBase64) return res.status(400).json({ error: 'Arquivo não enviado.' });
    if (!ACCEPTED_MIME.includes(String(mimeType))) return res.status(400).json({ error: 'Formato não aceito. Envie PDF, JPG, PNG ou WEBP.' });
    const bytes = Math.floor((fileBase64.length * 3) / 4);
    if (bytes > MAX_FILE_BYTES) return res.status(413).json({ error: 'Arquivo grande demais (máx. 3 MB). Divida o PDF ou tire a foto em resolução menor.' });
    if (!/^[A-Za-z0-9+/=\r\n]+$/.test(fileBase64.slice(0, 2000))) return res.status(400).json({ error: 'Arquivo inválido.' });

    const today = new Date().toISOString().slice(0, 10);
    const result = await askGemini(
      [{ role: 'user', parts: [{ inlineData: { mimeType, data: fileBase64 } }, { text: extractPrompt(today, hint) }] }],
      EXTRACT_SCHEMA,
      T.extract,
    );
    if (!result.ok) {
      return res.status(result.reason === 'sem_chave' ? 503 : 502).json({
        error: 'A IA não conseguiu ler o arquivo.',
        aiStatus: { reason: result.reason, model: result.model, detail: result.detail },
      });
    }
    const data = result.data as { documentType?: string; institution?: string; transactions?: RawTx[] };
    const institution = cleanText(data.institution, 40);
    const docType = data.documentType === 'fatura' ? 'Fatura' : data.documentType === 'extrato' ? 'Extrato' : 'Documento';
    const label = cleanText(account, 40) || [docType, institution].filter(Boolean).join(' ');
    const transactions = sanitize(Array.isArray(data.transactions) ? data.transactions : [], {
      account: label,
      source: mimeType === 'application/pdf' ? 'pdf' : 'imagem',
    });
    return res.json({ documentType: data.documentType ?? 'outro', institution, account: label, transactions, model: result.model });
  } catch (err) {
    console.error('Erro em /api/extract:', err);
    return res.status(500).json({ error: 'Erro inesperado ao ler o arquivo.' });
  }
});

// ---------------------------------------------------------------------------
// 2) Organizador: plano de realocação e objetivos (recebe só números agregados)
// ---------------------------------------------------------------------------

const ADVISOR_SCHEMA = {
  type: 'object',
  properties: {
    diagnosis: { type: 'string', description: '3 a 5 frases curtas, em português, tratando o usuário por "você"' },
    reallocations: {
      type: 'array',
      items: {
        type: 'object',
        properties: { from: { type: 'string' }, to: { type: 'string' }, amount: { type: 'number' }, reason: { type: 'string' } },
        required: ['from', 'to', 'amount', 'reason'],
      },
    },
    goalSuggestions: {
      type: 'array',
      items: {
        type: 'object',
        properties: { name: { type: 'string' }, target: { type: 'number' }, monthly: { type: 'number' }, why: { type: 'string' } },
        required: ['name', 'target', 'monthly', 'why'],
      },
    },
    alerts: { type: 'array', items: { type: 'string' } },
    nextSteps: { type: 'array', items: { type: 'string' } },
  },
  required: ['diagnosis', 'reallocations', 'goalSuggestions', 'alerts', 'nextSteps'],
};

const str = (v: unknown, n: number) => cleanText(v, n);
const money = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n < 1e8 ? Math.round(n * 100) / 100 : 0;
};

app.post('/api/advisor', async (req: Request, res: Response) => {
  try {
    const summary = req.body?.summary;
    if (!summary || typeof summary !== 'object') return res.status(400).json({ error: 'Resumo financeiro não enviado.' });
    const question = str(summary.pergunta, 400);
    const prompt = `Você é um organizador financeiro pessoal, prático e direto, para brasileiros. Abaixo estão as médias mensais do usuário (em R$), já calculadas pelo app, o método de organização escolhido e as realocações que o app calculou por regra.

Tarefa:
- Faça um diagnóstico curto e humano (sem jargão, sem julgamento).
- Proponha realocações mensais concretas: de qual categoria tirar, para onde mandar (objetivo, reserva de emergência, quitar dívida ou investimento), quanto e por quê. Use as realocações calculadas como base; ajuste se fizer sentido. Os valores precisam caber nos gastos reais (não corte mais do que a pessoa gasta na categoria) e nunca sugira cortar pagamento de dívida.
- Sugira até 3 objetivos financeiros novos com valor-alvo e quanto guardar por mês, se fizer sentido (ex.: reserva de emergência de 6 meses dos gastos essenciais).
- Liste alertas importantes e de 3 a 5 próximos passos práticos (ex.: "agende um PIX automático de R$ 300 no dia 5 para a reserva").
- Não recomende ativos específicos (ações, fundos, criptomoedas). Pode citar tipos (Tesouro Selic, CDB com liquidez diária).
- Responda SÓ com os dados no formato JSON pedido.
${question ? `\nO usuário perguntou: "${question}" — responda a isso no diagnóstico.` : ''}

Dados:
${JSON.stringify({ ...summary, pergunta: undefined }).slice(0, 12_000)}`;

    const result = await askGemini(prompt, ADVISOR_SCHEMA, T.advisor, 0.4);
    if (!result.ok) return res.json({ source: 'automatico', aiStatus: { reason: result.reason, model: result.model, detail: result.detail } });
    const d = result.data as Record<string, unknown>;
    const arr = (v: unknown) => (Array.isArray(v) ? v.slice(0, 12) : []);
    return res.json({
      source: 'ia',
      aiStatus: { reason: 'ok', model: result.model, detail: '' },
      plan: {
        source: 'ia',
        diagnosis: str(d.diagnosis, 1500),
        reallocations: arr(d.reallocations)
          .map((r: any) => ({ from: str(r?.from, 60), to: str(r?.to, 60), amount: money(r?.amount), reason: str(r?.reason, 240) }))
          .filter(r => r.from && r.to && r.amount > 0),
        goalSuggestions: arr(d.goalSuggestions)
          .map((g: any) => ({ name: str(g?.name, 60), target: money(g?.target), monthly: money(g?.monthly), why: str(g?.why, 240) }))
          .filter(g => g.name && g.target > 0),
        alerts: arr(d.alerts).map(a => str(a, 300)).filter(Boolean),
        nextSteps: arr(d.nextSteps).map(a => str(a, 300)).filter(Boolean),
      },
    });
  } catch (err) {
    console.error('Erro em /api/advisor:', err);
    return res.status(500).json({ error: 'Erro inesperado no organizador.' });
  }
});

// ---------------------------------------------------------------------------
// 3) Assistente (chat que consulta e gerencia o app)
// As ferramentas rodam no aparelho; aqui só repassamos a conversa ao Gemini.
// ---------------------------------------------------------------------------

/** Data de hoje no horário de Brasília. */
const todayBR = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());

app.post('/api/chat', async (req: Request, res: Response) => {
  try {
    const { contents, error } = cleanContents(req.body?.contents);
    if (error) return res.status(400).json({ error });
    const contexto = cleanText(req.body?.context, 3000);
    const prefer = typeof req.body?.model === 'string' && /^gemini-[\w.-]{1,40}$/.test(req.body.model) ? req.body.model : undefined;
    const r = await callGemini(
      contents,
      {
        systemInstruction: assistantSystemPrompt(todayBR(), contexto || 'Sem dados importados ainda.'),
        tools: [{ functionDeclarations: FUNCTION_DECLARATIONS as any }],
        temperature: 0.5,
        maxOutputTokens: 4096,
      },
      T.chat,
      prefer,
    );
    if (!r.ok) return res.status(r.reason === 'sem_chave' ? 503 : 502).json({ error: 'O assistente não respondeu.', aiStatus: { reason: r.reason, model: r.model, detail: r.detail } });
    const parts = cleanModelParts(r.response?.candidates?.[0]?.content?.parts);
    if (!parts.length) {
      const blocked = r.response?.promptFeedback?.blockReason;
      return res.status(502).json({ error: 'O assistente não respondeu.', aiStatus: { reason: blocked ? 'bloqueado' : 'vazio', model: r.model, detail: String(r.response?.candidates?.[0]?.finishReason || '') } });
    }
    res.json({ parts, model: r.model });
  } catch (err) {
    console.error('Erro em /api/chat:', err);
    res.status(500).json({ error: 'Erro inesperado no assistente.' });
  }
});

registerOpenFinance(app);

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, ai: !!apiKey, model: workingModel || GEMINI_MODEL, maxFileBytes: MAX_FILE_BYTES, openFinance: openFinanceEnabled, openFinanceSandbox });
});

app.use('/api', (_req, res) => res.status(404).json({ error: 'Rota não encontrada.' }));
