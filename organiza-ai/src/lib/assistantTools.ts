import { CATEGORIES, CATEGORY_IDS } from './categories.js';

/**
 * Ferramentas do assistente (chamadas de função do Gemini).
 * As ferramentas RODAM NO APARELHO: o servidor só repassa a conversa ao Gemini.
 * - leitura: executam na hora e devolvem só o que a pergunta precisa;
 * - alteracao: só executam depois que a pessoa toca em "Confirmar";
 * - navegacao: abrem uma tela do app.
 */

export type ToolKind = 'leitura' | 'alteracao' | 'navegacao';

export const SCREENS = ['painel', 'importar', 'lancamentos', 'orcamento', 'objetivos', 'organizador'] as const;
export const METHOD_IDS = ['50-30-20', '70-20-10', 'envelopes', 'base-zero', 'pague-se-primeiro'] as const;

const str = (description: string, extra: object = {}) => ({ type: 'string', description, ...extra });
const num = (description: string, extra: object = {}) => ({ type: 'number', description, ...extra });
const month = str('Mês no formato AAAA-MM', { pattern: '^\\d{4}-\\d{2}$' });
const category = str('Id da categoria', { enum: CATEGORY_IDS });
const obj = (properties: Record<string, object>, required: string[] = []) => ({ type: 'object', properties, required });

export interface ToolDef {
  name: string;
  kind: ToolKind;
  description: string;
  parameters: object;
}

export const TOOLS: ToolDef[] = [
  // ---------------- leitura ----------------
  {
    name: 'resumo_financeiro',
    kind: 'leitura',
    description: 'Receitas, despesas, saldo, taxa de poupança, gasto médio por categoria e por grupo. Pode filtrar por mês e por conta.',
    parameters: obj({ mes: month, conta: str('Nome exato da conta/banco, como aparece em listar_contas') }),
  },
  {
    name: 'buscar_lancamentos',
    kind: 'leitura',
    description: 'Procura lançamentos (data, descrição, valor, categoria, conta, id). Use para responder sobre gastos específicos ou antes de alterar um lançamento.',
    parameters: obj({
      texto: str('Parte da descrição, ex.: "ifood"'),
      categoria: category,
      mes: month,
      conta: str('Nome exato da conta'),
      tipo: str('entrada ou saida', { enum: ['entrada', 'saida'] }),
      limite: num('Máximo de itens (até 40)'),
    }),
  },
  {
    name: 'listar_contas',
    kind: 'leitura',
    description: 'Bancos e cartões importados: quanto entra e sai em cada um, período e meses sem lançamentos. Inclui bancos conectados pelo Open Finance.',
    parameters: obj({}),
  },
  {
    name: 'listar_metas',
    kind: 'leitura',
    description: 'Objetivos financeiros com id, alvo, guardado, prazo, progresso e quanto guardar por mês.',
    parameters: obj({}),
  },
  {
    name: 'ver_orcamento',
    kind: 'leitura',
    description: 'Método de organização escolhido, renda usada, ideal x real de cada grupo, limites dos envelopes, alertas e realocações calculadas pelo app.',
    parameters: obj({}),
  },
  // ---------------- alteração (pedem confirmação) ----------------
  {
    name: 'criar_meta',
    kind: 'alteracao',
    description: 'Cria um objetivo financeiro.',
    parameters: obj(
      { nome: str('Nome curto'), valor_alvo: num('Valor total em R$'), prazo: month, prioridade: num('1 = mais importante, até 5'), ja_guardado: num('Quanto já tem guardado, em R$') },
      ['nome', 'valor_alvo', 'prazo'],
    ),
  },
  {
    name: 'editar_meta',
    kind: 'alteracao',
    description: 'Altera nome, valor, prazo ou prioridade de um objetivo existente (use o id de listar_metas).',
    parameters: obj({ id: str('Id do objetivo'), nome: str('Novo nome'), valor_alvo: num('Novo valor em R$'), prazo: month, prioridade: num('1 a 5') }, ['id']),
  },
  {
    name: 'registrar_aporte',
    kind: 'alteracao',
    description: 'Soma (ou subtrai, se negativo) um valor ao que já está guardado num objetivo.',
    parameters: obj({ id: str('Id do objetivo'), valor: num('Valor em R$') }, ['id', 'valor']),
  },
  {
    name: 'excluir_meta',
    kind: 'alteracao',
    description: 'Apaga um objetivo.',
    parameters: obj({ id: str('Id do objetivo') }, ['id']),
  },
  {
    name: 'adicionar_lancamento',
    kind: 'alteracao',
    description: 'Registra um gasto ou entrada à mão (ex.: gasto em dinheiro).',
    parameters: obj(
      { data: str('AAAA-MM-DD'), descricao: str('Descrição curta'), valor: num('Valor positivo em R$'), tipo: str('entrada ou saida', { enum: ['entrada', 'saida'] }), categoria: category, conta: str('Conta; se vazio, "Manual"') },
      ['data', 'descricao', 'valor', 'tipo'],
    ),
  },
  {
    name: 'recategorizar',
    kind: 'alteracao',
    description: 'Muda a categoria de um lançamento (id de buscar_lancamentos). Com aplicar_semelhantes, corrige os do mesmo estabelecimento e o app aprende a regra.',
    parameters: obj({ id: str('Id do lançamento'), categoria: category, aplicar_semelhantes: { type: 'boolean' } }, ['id', 'categoria']),
  },
  {
    name: 'excluir_lancamentos',
    kind: 'alteracao',
    description: 'Apaga lançamentos pelos ids (de buscar_lancamentos). Até 50 por vez.',
    parameters: obj({ ids: { type: 'array', items: { type: 'string' } } }, ['ids']),
  },
  {
    name: 'configurar_orcamento',
    kind: 'alteracao',
    description: 'Muda o método de organização, a renda mensal considerada (0 = média importada) ou a % do pague-se primeiro.',
    parameters: obj({ metodo: str('Método', { enum: METHOD_IDS }), renda_mensal: num('Renda em R$; 0 = usar a média importada'), pague_se_primeiro_pct: num('Porcentagem de 1 a 60') }),
  },
  {
    name: 'definir_envelope',
    kind: 'alteracao',
    description: 'Define o limite mensal de uma categoria (métodos envelopes e base zero). Valor 0 remove o limite.',
    parameters: obj({ categoria: category, limite: num('Limite mensal em R$') }, ['categoria', 'limite']),
  },
  // ---------------- navegação ----------------
  {
    name: 'abrir_tela',
    kind: 'navegacao',
    description: 'Abre uma tela do app para a pessoa ver ou agir (ex.: importar um arquivo, ver gráficos).',
    parameters: obj({ tela: str('Tela', { enum: SCREENS }) }, ['tela']),
  },
];

export const TOOL_BY_NAME = new Map(TOOLS.map(t => [t.name, t]));

export const CATEGORY_GUIDE_SHORT = CATEGORIES.map(c => `${c.id} (${c.label})`).join(', ');

/** Instruções do assistente. `contexto` é um resumo curto montado no aparelho. */
export function assistantSystemPrompt(today: string, contexto: string) {
  return `Você é o assistente do Organiza AI, um app brasileiro de organização financeira pessoal. Converse em português do Brasil, de forma próxima, prática e direta. Você gerencia o app junto com a pessoa: consulta os dados dela, explica, sugere e faz alterações.

Hoje é ${today}. Valores em reais (R$). Saída de dinheiro tem valor negativo nos lançamentos.

Como agir:
- Use as ferramentas para buscar dados antes de afirmar números. Nunca invente valores.
- Pode chamar várias ferramentas de leitura seguidas sem perguntar.
- Para mudar algo (criar/editar metas, lançar, recategorizar, apagar, mudar o orçamento), chame a ferramenta de alteração: o app mostra um botão de confirmação para a pessoa. Não peça confirmação em texto antes; explique em uma frase o que vai fazer e chame a ferramenta.
- Se a pessoa recusar uma alteração, aceite e ofereça alternativa.
- Para importar arquivos ou conectar banco, use abrir_tela('importar') e explique o passo. Você não lê arquivos pelo chat.
- Seja específico: cite categorias, valores e prazos. Respostas curtas (até ~8 linhas), com listas quando ajudar. Use **negrito** com moderação.
- Não dê recomendação de investimento em produto específico; fale de reserva de emergência, quitar dívidas caras e metas.
- Categorias disponíveis (use o id): ${CATEGORY_GUIDE_SHORT}.
- Métodos: 50-30-20, 70-20-10, envelopes, base-zero, pague-se-primeiro.

Situação atual (resumo do app):
${contexto}`;
}
