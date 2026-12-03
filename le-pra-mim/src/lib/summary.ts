/**
 * Resumo local (sem internet): monta 2 a 3 frases com o essencial a partir do tipo de
 * documento e dos dados extraídos. Nunca inventa: só usa o que foi encontrado no texto.
 */
import { classify, DOC_TYPES, type DocType } from './classify';
import { extract, formatDate, formatMoney, type Extracted } from './extract';
import { fold, lines, splitSentences, truncate } from './text';

export interface Highlight {
  label: string;
  value: string;
}

export interface Summary {
  type: DocType;
  confidence: 'alta' | 'media' | 'baixa';
  /** Frases do resumo, prontas para ler em voz alta */
  sentences: string[];
  highlights: Highlight[];
  warnings: string[];
  source: 'local' | 'ia';
}

const DAY = 86_400_000;

function startOfDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

function dueSentence(due: Date, today: Date): { text: string; warning?: string } {
  const diff = Math.round((startOfDay(due) - startOfDay(today)) / DAY);
  const base = `vencimento em ${formatDate(due)}`;
  if (diff < 0) return { text: base, warning: `A data de vencimento (${formatDate(due)}) já passou. Pode haver multa e juros.` };
  if (diff === 0) return { text: `${base}, ou seja, hoje` };
  if (diff === 1) return { text: `${base}, ou seja, amanhã` };
  if (diff <= 7) return { text: `${base}, daqui a ${diff} dias` };
  return { text: base };
}

/** Primeira frase do texto que contém algum dos termos. */
function sentenceWith(sentences: string[], re: RegExp, max = 220): string | undefined {
  const s = sentences.find((x) => re.test(fold(x)));
  return s ? truncate(s, max) : undefined;
}

/** Frase logo após um título de seção (ex.: "PARA QUE ESTE MEDICAMENTO É INDICADO?"). */
function afterHeading(text: string, heading: RegExp, max = 220): string | undefined {
  const ls = lines(text);
  const i = ls.findIndex((l) => heading.test(fold(l)));
  if (i < 0) return undefined;
  const rest = ls.slice(i + 1, i + 6).join(' ');
  const first = splitSentences(rest)[0];
  return first ? truncate(first, max) : undefined;
}

function billSummary(type: DocType, x: Extracted, today: Date, out: Summary) {
  const info = DOC_TYPES[type];
  let first = info.noun;
  if (x.total) first += ` de ${formatMoney(x.total.value)}`;
  if (x.dueDate) {
    const due = dueSentence(x.dueDate, today);
    first += `, ${due.text}`;
    if (due.warning) out.warnings.push(due.warning);
  }
  out.sentences.push(`${first}.`);

  const extra: string[] = [];
  if (x.consumption) {
    const unit = x.consumption.unit === 'm³' ? 'metros cúbicos' : x.consumption.unit;
    extra.push(`consumo de ${x.consumption.value.toLocaleString('pt-BR')} ${unit}`);
  }
  if (x.percentChange) extra.push(`${x.percentChange.value.toLocaleString('pt-BR')}% ${x.percentChange.direction} do período anterior`);
  if (extra.length) out.sentences.push(`${extra.join(', ').replace(/^./, (c) => c.toUpperCase())}.`);

  if (x.referenceMonth) out.highlights.push({ label: 'Referência', value: x.referenceMonth });
  if (x.total) out.highlights.unshift({ label: 'Valor', value: formatMoney(x.total.value) });
  if (x.dueDate) out.highlights.splice(x.total ? 1 : 0, 0, { label: 'Vencimento', value: formatDate(x.dueDate) });
  if (x.consumption) out.highlights.push({ label: 'Consumo', value: `${x.consumption.value.toLocaleString('pt-BR')} ${x.consumption.unit}` });
  if (!x.total && !x.dueDate) out.warnings.push('Não consegui ler o valor e o vencimento com segurança. Confira no texto completo.');
}

export function summarize(text: string, today = new Date()): Summary {
  const { type, confidence } = classify(text);
  const x = extract(text);
  const f = fold(text);
  const sentences = splitSentences(text);
  const out: Summary = { type, confidence, sentences: [], highlights: [], warnings: [], source: 'local' };
  if (!/[\p{L}\p{N}]/u.test(text)) {
    out.sentences.push('Não encontrei texto suficiente para resumir.');
    return out;
  }

  if (DOC_TYPES[type].isBill) {
    billSummary(type, x, today, out);
    if (type === 'cartao') {
      const min = f.match(/pagamento minimo[^\d]{0,30}(\d{1,3}(?:\.\d{3})*,\d{2})/);
      if (min) out.sentences.push(`O pagamento mínimo é de R$ ${min[1]}, mas pagar só o mínimo gera juros altos.`);
    }
    if (type === 'multa') out.warnings.push('Confira o prazo para recurso ou indicação de condutor no texto completo.');
  } else if (type === 'bula') {
    const ind =
      afterHeading(text, /para que (este|esse) medicamento e indicado|indicacoes?\b/) ??
      sentenceWith(sentences, /indicado para|indicado no tratamento/);
    out.sentences.push('Bula de remédio.');
    if (ind) out.sentences.push(`Indicação: ${ind}`);
    const dose = afterHeading(text, /como devo usar|posologia/);
    if (dose) out.sentences.push(`Como usar: ${dose}`);
    out.warnings.push('Siga sempre a orientação do seu médico ou farmacêutico. Leia as contraindicações no texto completo.');
  } else if (type === 'receita') {
    const meds = lines(text)
      .filter((l) => /\d+\s?(mg|ml|mcg|g)\b|comprimido|capsula|gotas|tomar|aplicar/i.test(fold(l)))
      .slice(0, 3);
    out.sentences.push(meds.length ? `Receita médica com ${meds.length === 1 ? 'esta orientação' : 'estas orientações'}:` : 'Receita médica.');
    out.sentences.push(...meds.map((m) => truncate(m, 160)));
    out.warnings.push('Em caso de dúvida sobre a dose ou o horário, pergunte ao médico ou farmacêutico.');
  } else if (type === 'exame') {
    out.sentences.push('Resultado de exame laboratorial.');
    const flagged = lines(text).filter((l) => /\b(alto|baixo|alterado|acima|abaixo)\b|[↑↓*]\s*$/.test(fold(l))).slice(0, 3);
    if (flagged.length) out.sentences.push(`Itens que parecem marcados: ${flagged.map((l) => truncate(l, 80)).join('; ')}.`);
    out.warnings.push('Só o médico pode interpretar o resultado. Leve o exame à consulta.');
  } else if (type === 'juridico') {
    out.sentences.push('Documento jurídico ou contrato.');
    const deadline = sentenceWith(sentences, /\bprazo\b|no prazo de|dias (uteis|corridos)/);
    if (deadline) out.sentences.push(`Prazo mencionado: ${deadline}`);
    if (x.amounts.length) out.sentences.push(`Valores citados: ${x.amounts.slice(0, 3).map((a) => formatMoney(a.value)).join(', ')}.`);
    out.warnings.push('Documentos jurídicos têm prazos e detalhes importantes. Leia o texto completo e, se precisar, procure um advogado ou a Defensoria Pública.');
  } else if (type === 'banco') {
    const subject = sentences.find((s) => s.length > 40 && !/prezad/i.test(s));
    out.sentences.push('Carta ou extrato do banco.');
    if (subject) out.sentences.push(truncate(subject, 200));
    if (x.total) out.highlights.push({ label: 'Valor', value: formatMoney(x.total.value) });
    if (x.dueDate) out.highlights.push({ label: 'Prazo', value: formatDate(x.dueDate) });
  } else if (type === 'cardapio') {
    const items = lines(text).filter((l) => /\d+,\d{2}\s*$/.test(l) && l.length < 60);
    const prices = x.amounts.length ? x.amounts.map((a) => a.value) : items.map((l) => parseFloat(l.match(/(\d+),(\d{2})\s*$/)!.slice(1).join('.')));
    out.sentences.push(`Cardápio com ${items.length || prices.length} itens com preço.`);
    if (prices.length) {
      out.sentences.push(`Os preços vão de ${formatMoney(Math.min(...prices))} a ${formatMoney(Math.max(...prices))}.`);
    }
    const sample = items.slice(0, 3).map((l) => l.replace(/[.\s]*(R\$)?\s*\d+,\d{2}\s*$/, '').trim()).filter(Boolean);
    if (sample.length) out.sentences.push(`Alguns itens: ${sample.join(', ')}.`);
  } else if (type === 'aviso') {
    out.sentences.push(`O texto diz: ${truncate(text.replace(/\s+/g, ' '), 200)}`);
  } else {
    out.sentences.push(...sentences.slice(0, 2).map((s) => truncate(s, 200)));
    if (x.total) out.sentences.push(`Valor encontrado: ${formatMoney(x.total.value)}.`);
    if (x.dueDate) out.sentences.push(`Data limite: ${formatDate(x.dueDate)}.`);
  }

  // Alerta de golpe: pede senha/código ou pressiona por pagamento rápido via Pix/link
  const asksSecret = /\b(senha|token|codigo de seguranca|codigo de verificacao|cvv)\b/.test(f) && /(informe|digite|envie|confirme|atualize)/.test(f);
  const urgency = /(urgente|imediatamente|ultimo aviso|sera bloquead|sera cancelad|evite o bloqueio|em ate 24 ?h)/.test(f);
  if (asksSecret) out.warnings.unshift('Cuidado: bancos e empresas sérias não pedem senha ou código por carta, mensagem ou link. Pode ser golpe.');
  else if (urgency && (x.pix || /https?:\/\/|www\./.test(f))) {
    out.warnings.unshift('Atenção: o texto pede ação urgente com Pix ou link. Confirme pelo telefone oficial da empresa antes de pagar.');
  }

  if (!out.sentences.length) out.sentences.push('Não encontrei texto suficiente para resumir.');
  return out;
}

/** Texto único do resumo, para leitura em voz alta. */
export function summaryToSpeech(s: Summary): string {
  return [...s.sentences, ...s.warnings].join(' ');
}
