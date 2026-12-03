/** Identifica o tipo de documento por palavras-chave (roda no aparelho, sem internet). */
import { fold } from './text';

export type DocType =
  | 'luz'
  | 'agua'
  | 'telefone'
  | 'cartao'
  | 'boleto'
  | 'imposto'
  | 'multa'
  | 'banco'
  | 'bula'
  | 'receita'
  | 'exame'
  | 'juridico'
  | 'cardapio'
  | 'aviso'
  | 'outro';

export interface DocTypeInfo {
  label: string;
  /** artigo + nome, para frases: "Conta de luz", "Bula de remédio" */
  noun: string;
  emoji: string;
  /** Documentos em que um resumo pode omitir algo importante */
  sensitive: boolean;
  isBill: boolean;
}

export const DOC_TYPES: Record<DocType, DocTypeInfo> = {
  luz: { label: 'Conta de luz', noun: 'Conta de luz', emoji: '💡', sensitive: false, isBill: true },
  agua: { label: 'Conta de água', noun: 'Conta de água', emoji: '🚰', sensitive: false, isBill: true },
  telefone: { label: 'Telefone / internet', noun: 'Conta de telefone ou internet', emoji: '📱', sensitive: false, isBill: true },
  cartao: { label: 'Fatura do cartão', noun: 'Fatura do cartão de crédito', emoji: '💳', sensitive: false, isBill: true },
  boleto: { label: 'Boleto', noun: 'Boleto', emoji: '🧾', sensitive: false, isBill: true },
  imposto: { label: 'Imposto / taxa', noun: 'Cobrança de imposto ou taxa', emoji: '🏛️', sensitive: false, isBill: true },
  multa: { label: 'Multa', noun: 'Notificação de multa', emoji: '🚦', sensitive: true, isBill: true },
  banco: { label: 'Carta do banco', noun: 'Carta ou extrato do banco', emoji: '🏦', sensitive: false, isBill: false },
  bula: { label: 'Bula de remédio', noun: 'Bula de remédio', emoji: '💊', sensitive: true, isBill: false },
  receita: { label: 'Receita médica', noun: 'Receita médica', emoji: '🩺', sensitive: true, isBill: false },
  exame: { label: 'Resultado de exame', noun: 'Resultado de exame', emoji: '🧪', sensitive: true, isBill: false },
  juridico: { label: 'Documento jurídico', noun: 'Documento jurídico ou contrato', emoji: '⚖️', sensitive: true, isBill: false },
  cardapio: { label: 'Cardápio', noun: 'Cardápio', emoji: '🍽️', sensitive: false, isBill: false },
  aviso: { label: 'Placa / aviso', noun: 'Placa ou aviso', emoji: '🪧', sensitive: false, isBill: false },
  outro: { label: 'Documento', noun: 'Documento', emoji: '📄', sensitive: false, isBill: false },
};

/** Palavras-chave (sem acento, minúsculas) e peso. */
const RULES: Record<Exclude<DocType, 'aviso' | 'outro'>, [RegExp, number][]> = {
  luz: [
    [/energia eletrica/, 3],
    [/\bkwh\b/, 3],
    [/bandeira tarifaria/, 3],
    [/\b(enel|cemig|copel|celesc|coelba|cpfl|equatorial|neoenergia|energisa|eletropaulo|light s\.?a|cosern|celpe|elektro|rge)\b/, 3],
    [/distribuidora/, 1],
    [/\bmedidor\b/, 1],
  ],
  agua: [
    [/\b(sabesp|cedae|copasa|sanepar|embasa|compesa|caesb|cagece|corsan|casan|saneago|aguas do rio|aegea|iguá)\b/, 3],
    [/saneamento/, 2],
    [/\besgoto\b/, 2],
    [/\bm3\b|m³/, 2],
    [/abastecimento de agua|consumo de agua|\bagua\b/, 1],
    [/hidrometro/, 2],
  ],
  telefone: [
    [/\b(vivo|claro|tim|oi|nextel|algar|sky|net virtua)\b/, 2],
    [/\binternet\b|banda larga|fibra/, 2],
    [/\bgb\b|franquia de dados|ligacoes/, 2],
    [/telefonia|linha movel|plano pos/, 2],
  ],
  cartao: [
    [/cartao de credito/, 3],
    [/pagamento minimo/, 3],
    [/limite (total|disponivel)/, 2],
    [/fatura/, 1],
    [/parcela \d+\/\d+|\d{2}\/\d{2} parc/, 1],
  ],
  boleto: [
    [/linha digitavel/, 3],
    [/\bbeneficiario\b/, 2],
    [/\bpagador\b/, 2],
    [/\bboleto\b/, 2],
    [/nosso numero|codigo de barras/, 2],
  ],
  imposto: [
    [/\b(iptu|ipva|darf|das|itbi|icms|gru)\b/, 3],
    [/receita federal|prefeitura|secretaria da fazenda|sefaz/, 2],
    [/\bimposto\b|\btributo\b|\btaxa de\b/, 1],
  ],
  multa: [
    [/auto de infracao|notificacao de autuacao|notificacao de penalidade/, 4],
    [/\bdetran\b|\bdenatran\b|\bsenatran\b/, 2],
    [/\bmulta\b/, 2],
    [/\binfracao\b|\bplaca do veiculo\b|\brenavam\b/, 2],
  ],
  banco: [
    [/\bbanco\b/, 1],
    [/\bagencia\b.*\bconta\b|conta corrente|conta poupanca/, 2],
    [/\bextrato\b|\bsaldo\b/, 2],
    [/prezad[oa] client/, 2],
    [/emprestimo|financiamento|cheque especial|renegociacao|\bdivida\b/, 2],
    [/\bsac\b|ouvidoria/, 1],
  ],
  bula: [
    [/\bposologia\b/, 3],
    [/contraindica/, 3],
    [/reacoes adversas|efeitos colaterais/, 3],
    [/como devo usar este medicamento|para que este medicamento e indicado|o que devo saber antes de usar/, 4],
    [/farmaceutic[oa] responsavel|\bms\b \d|registro ms/, 2],
    [/composicao|excipientes|principio ativo/, 2],
  ],
  receita: [
    [/receituario|prescricao|receita medica/, 3],
    [/\bcrm\b/, 3],
    [/uso (oral|topico|continuo|externo)/, 2],
    [/\btomar\b|\bcomprimidos?\b|\bgotas\b|\bcapsulas?\b|de \d+ em \d+ horas/, 1],
  ],
  exame: [
    [/valores? de referencia/, 4],
    [/\blaboratorio\b|\blaudo\b/, 2],
    [/hemograma|glicose|colesterol|creatinina|leucocitos|hemoglobina|triglicer/, 3],
    [/\bresultado\b/, 1],
    [/\bmg\/dl\b|\bg\/dl\b|\bu\/l\b/, 2],
  ],
  juridico: [
    [/\bclausula\b/, 2],
    [/contratante|contratad[oa]|locador|locatario/, 2],
    [/intimacao|citacao|mandado|tribunal|vara (civel|do trabalho|criminal)|processo n/, 4],
    [/\bfica(m)? obrigad|sob pena de|nos termos d/, 1],
    [/\bcartorio\b|\bprotesto\b|notificacao extrajudicial/, 3],
  ],
  cardapio: [
    [/cardapio|\bmenu\b/, 3],
    [/\b(entradas|pratos principais|sobremesas|bebidas|porcoes|lanches|pizzas)\b/, 2],
    [/\b(refrigerante|suco|cerveja|agua mineral|cafe)\b/, 1],
  ],
};

export interface Classification {
  type: DocType;
  confidence: 'alta' | 'media' | 'baixa';
  scores: Partial<Record<DocType, number>>;
}

export function classify(text: string): Classification {
  const f = fold(text);
  const scores: Partial<Record<DocType, number>> = {};
  for (const [type, rules] of Object.entries(RULES) as [DocType, [RegExp, number][]][]) {
    let s = 0;
    for (const [re, w] of rules) if (re.test(f)) s += w;
    if (s) scores[type] = s;
  }

  // Cardápio: muitas linhas curtas terminando em preço
  const priceLines = text.split('\n').filter((l) => /\d+,\d{2}\s*$/.test(l.trim()) && l.trim().length < 60).length;
  if (priceLines >= 5) scores.cardapio = (scores.cardapio ?? 0) + 2;

  // Uma conta de consumo com linha digitável não é "boleto genérico"
  for (const t of ['luz', 'agua', 'telefone', 'cartao', 'imposto'] as DocType[]) {
    if ((scores[t] ?? 0) >= 3 && scores.boleto) scores.boleto -= 2;
  }

  const ranked = (Object.entries(scores) as [DocType, number][]).sort((a, b) => b[1] - a[1]);
  const [best, second] = ranked;
  if (!best || best[1] < 2) {
    const short = text.trim().length < 160;
    return { type: short ? 'aviso' : 'outro', confidence: 'baixa', scores };
  }
  const margin = best[1] - (second?.[1] ?? 0);
  const confidence = best[1] >= 5 && margin >= 2 ? 'alta' : best[1] >= 3 ? 'media' : 'baixa';
  return { type: best[0], confidence, scores };
}
