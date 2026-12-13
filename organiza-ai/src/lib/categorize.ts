import type { CategoryId } from './categories.js';
import type { CategoryRule, Transaction } from './types.js';

/**
 * Categorização por palavras-chave. Usada no CSV, nos lançamentos manuais e
 * para conferir a categoria que a IA devolveu quando ela vem como "outros".
 * Ordem importa: a primeira regra que bater vence.
 */
const KEYWORDS: [CategoryId, RegExp][] = [
  ['fatura', /pagamento (de )?fatura|pgto fatura|pag fat|fatura cart|pagamento recebido|pagto cartao/],
  ['investimentos', /aplicac|tesouro|\bcdb\b|\blci\b|\blca\b|corretora|invest|previdencia|xp inv|\brico\b|btg|nuinvest|poupanca/],
  ['dividas', /juros|iof|multa|encargo|rotativo|emprestimo|financiamento|consignado|mora\b|anuidade/],
  ['salario', /salario|folha|pro.?labore|vencimento|pagto func|remuneracao|ferias|13o|decimo terceiro/],
  ['renda_extra', /rendimento|reembolso|estorno|cashback|dividendo|pix recebido|ted recebida|doc recebido/],
  ['transferencia', /transf(erencia)? (entre|para) (contas|mesma titularidade)|ted mesma|resgate/],
  ['moradia', /aluguel|condominio|iptu|imobiliaria|quinto ?andar/],
  ['contas', /energia|enel|\blight\b|cemig|copel|celpe|coelba|sabesp|cedae|copasa|agua|esgoto|vivo|claro|\btim\b|\boi\b|internet|net servicos|gas natural|comgas|ultragaz/],
  ['mercado', /mercado|supermerc|atacad|assai|carrefour|pao de acucar|extra hiper|hortifruti|sacolao|acougue|padaria/],
  ['restaurantes', /ifood|rappi|restaur|lanchon|burger|mcdonald|\bbk\b|pizza|\bbar\b|cafe|starbucks|outback|sushi|ze delivery/],
  ['transporte', /uber|99 ?(pop|app|taxi)|cabify|posto|combust|shell|ipiranga|petrobras|br mania|estacion|sem parar|conectcar|veloe|pedagio|metro|onibus|bilhete unico|recarga transp/],
  ['saude', /farmac|drogar|droga ?raia|drogasil|pague menos|hospital|clinica|laborat|medic|odonto|dentista|unimed|amil|bradesco saude|sulamerica|hapvida|psicolog/],
  ['educacao', /escola|colegio|faculdade|universidade|curso|udemy|alura|livraria|mensalidade/],
  ['assinaturas', /netflix|spotify|disney|hbo|max\.com|prime video|amazon prime|youtube premium|deezer|apple\.com|icloud|google (one|storage)|globoplay|paramount|chatgpt|openai|adobe|microsoft|smart fit|academia|gympass|wellhub/],
  ['cuidados', /salao|barbearia|cabeleir|estetica|manicure|perfum|boticario|natura|sephora/],
  ['lazer', /cinema|ingresso|show|teatro|viagem|hotel|airbnb|booking|decolar|latam|gol linhas|azul linhas|parque|steam|playstation|xbox/],
  ['compras', /amazon|mercado ?livre|magalu|magazine|americanas|shopee|shein|aliexpress|renner|riachuelo|c&a|zara|centauro|netshoes|kabum|casas bahia/],
  ['impostos', /imposto|darf|ipva|licenciamento|detran|tarifa|cesta de servicos|taxa/],
];

/** Minúsculas, sem acento e sem espaços repetidos. */
export function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Chave do estabelecimento para aprender regras: tira números, datas, parcelas
 * e prefixos de meio de pagamento ("PIX", "COMPRA CARTAO"…).
 */
export function merchantKey(description: string): string {
  return normalize(description)
    .replace(/\b(pix|ted|doc|compra|cartao|debito|credito|pagamento|pagto|pag|enviado|enviada|recebido|recebida|transf(erencia)?|com|no|na|em)\b/g, ' ')
    .replace(/\d+\s*\/\s*\d+/g, ' ')
    .replace(/[\d*#.,:/-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40);
}

export function guessCategory(description: string, amount: number): CategoryId {
  const d = normalize(description);
  for (const [cat, re] of KEYWORDS) {
    if (!re.test(d)) continue;
    // Palavras de receita só valem para entradas, e de gasto só para saídas
    if ((cat === 'salario' || cat === 'renda_extra') && amount < 0) continue;
    return cat;
  }
  return amount > 0 ? 'renda_extra' : 'outros';
}

/** Aplica as regras que o usuário ensinou (têm prioridade sobre a IA e as palavras-chave). */
export function applyRules<T extends Pick<Transaction, 'description' | 'category'>>(tx: T, rules: CategoryRule[]): T {
  if (!rules.length) return tx;
  const key = merchantKey(tx.description);
  if (!key) return tx;
  const rule = rules.find(r => key.includes(r.match));
  return rule ? { ...tx, category: rule.category } : tx;
}

/** Cria ou atualiza a regra de um estabelecimento (a mais recente fica no começo). */
export function learnRule(rules: CategoryRule[], description: string, category: CategoryId): CategoryRule[] {
  const match = merchantKey(description);
  if (match.length < 3) return rules;
  return [{ match, category }, ...rules.filter(r => r.match !== match)].slice(0, 300);
}
