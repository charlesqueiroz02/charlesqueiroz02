/** Extração de dados do cotidiano brasileiro: valores, datas, vencimento, consumo, documentos. */
import { fold, lines } from './text';

export interface Money {
  value: number;
  raw: string;
}

export interface Extracted {
  amounts: Money[];
  total?: Money;
  dates: Date[];
  dueDate?: Date;
  referenceMonth?: string; // "12/2026"
  consumption?: { value: number; unit: 'kWh' | 'm³' | 'GB' };
  percentChange?: { value: number; direction: 'acima' | 'abaixo' };
  hasCpf: boolean;
  hasCnpj: boolean;
  barcode?: string;
  pix: boolean;
}

const MONEY_RE = /R\$\s?-?\s?(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:,\d{1,2})?)/g;
const BARE_MONEY_RE = /\b(\d{1,3}(?:\.\d{3})+,\d{2}|\d+,\d{2})\b/g;
const DATE_RE = /\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})\b/g;

export function parseMoney(raw: string): number {
  const n = raw.replace(/[^\d,-]/g, '').replace(',', '.');
  return Math.round(parseFloat(n) * 100) / 100;
}

export function formatMoney(v: number): string {
  return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }).replace(/ /g, ' ');
}

export function formatDate(d: Date): string {
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}/${d.getFullYear()}`;
}

function toDate(d: string, m: string, y: string): Date | null {
  const day = +d;
  const month = +m;
  let year = +y;
  if (y.length === 2) year += 2000;
  if (month < 1 || month > 12 || day < 1 || day > 31 || year < 1990 || year > 2100) return null;
  const dt = new Date(year, month - 1, day);
  return dt.getMonth() === month - 1 ? dt : null;
}

function moneyIn(s: string, allowBare: boolean): Money[] {
  const out: Money[] = [];
  for (const m of s.matchAll(MONEY_RE)) out.push({ value: parseMoney(m[1]), raw: m[0].trim() });
  if (!out.length && allowBare) {
    for (const m of s.replace(DATE_RE, ' ').matchAll(BARE_MONEY_RE)) {
      out.push({ value: parseMoney(m[1]), raw: `R$ ${m[1]}` });
    }
  }
  return out.filter((x) => Number.isFinite(x.value));
}

function datesIn(s: string): Date[] {
  const out: Date[] = [];
  for (const m of s.matchAll(DATE_RE)) {
    const d = toDate(m[1], m[2], m[3]);
    if (d) out.push(d);
  }
  return out;
}

/** Procura um valor/data na linha do rótulo ou na seguinte (comum em contas: rótulo em cima, valor embaixo). */
function nearLabel<T>(ls: string[], label: RegExp, pick: (s: string) => T[]): T | undefined {
  for (let i = 0; i < ls.length; i++) {
    const f = fold(ls[i]);
    const m = f.match(label);
    if (!m) continue;
    const after = ls[i].slice((m.index ?? 0) + m[0].length);
    const found = pick(after)[0] ?? pick(ls[i])[0] ?? (ls[i + 1] ? pick(ls[i + 1])[0] : undefined);
    if (found !== undefined) return found;
  }
  return undefined;
}

const TOTAL_LABELS = [
  /total a pagar/,
  /valor a pagar/,
  /valor total/,
  /total da fatura/,
  /valor do documento/,
  /valor cobrado/,
  /\btotal\b/,
  /\bvalor\b/,
];

const DUE_LABEL = /(vencimento|vence em|vencer em|\bvence\b|pagar ate|pague ate|data limite|pagavel ate)/;

export function extract(text: string): Extracted {
  const ls = lines(text);
  const folded = fold(text);
  const amounts = moneyIn(text, false);
  const dates = datesIn(text);

  let total: Money | undefined;
  for (const label of TOTAL_LABELS) {
    total = nearLabel(ls, label, (s) => moneyIn(s, true));
    if (total) break;
  }

  const dueDate = nearLabel(ls, DUE_LABEL, datesIn);

  const ref = text.match(/\b(0?[1-9]|1[0-2])\/(20\d{2})\b(?![/\d])/);
  const referenceMonth = ref ? `${ref[1].padStart(2, '0')}/${ref[2]}` : undefined;

  let consumption: Extracted['consumption'];
  const cons =
    nearLabel(ls, /consumo/, (s) => [...s.matchAll(/(\d+(?:[.,]\d+)?)\s*(kwh|m3|m³|gb)(?![\p{L}\d])/giu)]) ??
    [...text.matchAll(/(\d+(?:[.,]\d+)?)\s*(kwh|m3|m³)(?![\p{L}\d])/giu)][0];
  if (cons) {
    const unit = /kwh/i.test(cons[2]) ? 'kWh' : /gb/i.test(cons[2]) ? 'GB' : 'm³';
    consumption = { value: parseFloat(cons[1].replace(/\.(?=\d{3}\b)/, '').replace(',', '.')), unit };
  }

  let percentChange: Extracted['percentChange'];
  const pc = folded.match(/(\d+(?:,\d+)?)\s?%\s*(acima|abaixo|maior|menor|a mais|a menos)/);
  if (pc) {
    percentChange = {
      value: parseFloat(pc[1].replace(',', '.')),
      direction: /acima|maior|a mais/.test(pc[2]) ? 'acima' : 'abaixo',
    };
  }

  const barcodeMatch = text.match(/\b\d{5}[.\s]?\d{5}\s+\d{5}[.\s]?\d{6}\s+\d{5}[.\s]?\d{6}\s+\d\s+\d{14}\b/);

  return {
    amounts,
    total,
    dates,
    dueDate,
    referenceMonth,
    consumption,
    percentChange,
    hasCpf: /\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/.test(text) || /\bcpf\b/.test(folded),
    hasCnpj: /\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/.test(text),
    barcode: barcodeMatch?.[0],
    pix: /\bpix\b|copia e cola|chave aleatoria/.test(folded),
  };
}

/** Esconde CPF, CNPJ e números longos (conta, cartão) para leitura em voz alta e compartilhamento. */
export function maskSensitive(text: string): string {
  return text
    .replace(/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g, (m) => `***.***.***-${m.slice(-2)}`)
    .replace(/(\bcpf\b[:\s]*)(\d{9})(\d{2})\b/gi, '$1*********$3')
    .replace(/\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/g, 'CNPJ oculto')
    .replace(/\b(\d{4})[ .-]?\d{4}[ .-]?\d{4}[ .-]?(\d{4})\b/g, '**** **** **** $2');
}
