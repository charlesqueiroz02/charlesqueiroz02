/**
 * Categorias do app e o "grupo" de cada uma.
 * O grupo é o que os métodos de organização usam (50/30/20, 70/20/10…):
 *  - essencial: o que você precisa pagar para viver
 *  - estilo:    escolhas (lazer, compras, delivery…) — onde mais cabe cortar
 *  - futuro:    investimentos e quitação de dívidas
 *  - receita:   entradas de dinheiro
 *  - neutro:    movimentações entre contas suas (não são gasto nem renda)
 */
export type Bucket = 'essencial' | 'estilo' | 'futuro' | 'receita' | 'neutro';

export const CATEGORIES = [
  { id: 'moradia', label: 'Moradia', bucket: 'essencial' },
  { id: 'contas', label: 'Contas da casa', bucket: 'essencial' },
  { id: 'mercado', label: 'Mercado', bucket: 'essencial' },
  { id: 'transporte', label: 'Transporte', bucket: 'essencial' },
  { id: 'saude', label: 'Saúde', bucket: 'essencial' },
  { id: 'educacao', label: 'Educação', bucket: 'essencial' },
  { id: 'impostos', label: 'Impostos e taxas', bucket: 'essencial' },
  { id: 'restaurantes', label: 'Restaurantes e delivery', bucket: 'estilo' },
  { id: 'lazer', label: 'Lazer e viagens', bucket: 'estilo' },
  { id: 'compras', label: 'Compras', bucket: 'estilo' },
  { id: 'assinaturas', label: 'Assinaturas', bucket: 'estilo' },
  { id: 'cuidados', label: 'Cuidados pessoais', bucket: 'estilo' },
  { id: 'outros', label: 'Outros gastos', bucket: 'estilo' },
  { id: 'dividas', label: 'Dívidas e juros', bucket: 'futuro' },
  { id: 'investimentos', label: 'Investimentos', bucket: 'futuro' },
  { id: 'salario', label: 'Salário', bucket: 'receita' },
  { id: 'renda_extra', label: 'Outras receitas', bucket: 'receita' },
  { id: 'transferencia', label: 'Transferência entre contas', bucket: 'neutro' },
  { id: 'fatura', label: 'Pagamento de fatura', bucket: 'neutro' },
] as const satisfies readonly { id: string; label: string; bucket: Bucket }[];

export type CategoryId = (typeof CATEGORIES)[number]['id'];

export const CATEGORY_IDS = CATEGORIES.map(c => c.id) as CategoryId[];

const byId = new Map<string, (typeof CATEGORIES)[number]>(CATEGORIES.map(c => [c.id, c]));

export const isCategoryId = (v: unknown): v is CategoryId => typeof v === 'string' && byId.has(v);
export const categoryLabel = (id: CategoryId) => byId.get(id)?.label ?? id;
export const categoryBucket = (id: CategoryId): Bucket => byId.get(id)?.bucket ?? 'estilo';

export const BUCKET_LABEL: Record<Bucket, string> = {
  essencial: 'Essenciais',
  estilo: 'Estilo de vida',
  futuro: 'Futuro',
  receita: 'Receitas',
  neutro: 'Entre contas',
};

/** Categorias de saída de dinheiro (para seletores de gasto e envelopes). */
export const EXPENSE_CATEGORIES = CATEGORIES.filter(c => c.bucket !== 'receita' && c.bucket !== 'neutro').map(c => c.id) as CategoryId[];
