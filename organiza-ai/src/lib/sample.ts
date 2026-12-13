import type { CategoryId } from './categories.js';
import { uid } from './format.js';
import type { Goal, Transaction } from './types.js';

/**
 * Dados de exemplo (3 meses) para conhecer o app sem enviar nenhum arquivo.
 * Os valores são fictícios.
 */
const MONTHLY: [number, string, number, CategoryId, string?][] = [
  [5, 'SALARIO EMPRESA EXEMPLO LTDA', 6500, 'salario'],
  [6, 'ALUGUEL APTO', -1900, 'moradia'],
  [8, 'ENEL ENERGIA', -210, 'contas'],
  [8, 'VIVO FIBRA INTERNET', -120, 'contas'],
  [9, 'NETFLIX.COM', -44.9, 'assinaturas'],
  [9, 'SPOTIFY', -21.9, 'assinaturas'],
  [10, 'SMART FIT', -119.9, 'assinaturas'],
  [10, 'DISNEY PLUS', -33.9, 'assinaturas'],
  [11, 'CARREFOUR HIPER', -486.3, 'mercado'],
  [12, 'IFOOD *RESTAURANTE', -78.5, 'restaurantes'],
  [13, 'UBER *TRIP', -32.4, 'transporte'],
  [14, 'POSTO SHELL', -220, 'transporte'],
  [15, 'DROGASIL', -86.7, 'saude'],
  [16, 'IFOOD *PIZZARIA', -92, 'restaurantes'],
  [17, 'ASSAI ATACADISTA', -398.2, 'mercado'],
  [18, 'AMAZON MARKETPLACE', -159.9, 'compras', '2/6'],
  [19, 'MAGALU LOJA', -249, 'compras', '4/10'],
  [20, 'IFOOD *HAMBURGUERIA', -64.9, 'restaurantes'],
  [21, 'CINEMARK INGRESSOS', -76, 'lazer'],
  [22, 'BAR DO ZE', -138, 'restaurantes'],
  [23, 'UBER *TRIP', -41.2, 'transporte'],
  [24, 'IOF COMPRA INTERNACIONAL', -12.8, 'dividas'],
  [25, 'RENNER LOJA', -189.9, 'compras'],
  [26, 'PAGAMENTO FATURA CARTAO', -2100, 'fatura'],
  [27, 'APLICACAO CDB LIQUIDEZ', -300, 'investimentos'],
  [28, 'PIX RECEBIDO FREELA', 800, 'renda_extra'],
];

export function sampleData(now = new Date()): { transactions: Transaction[]; goals: Goal[] } {
  const transactions: Transaction[] = [];
  for (let back = 3; back >= 1; back--) {
    const d = new Date(now.getFullYear(), now.getMonth() - back, 1);
    const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const wobble = 1 + (back - 2) * 0.06; // meses um pouco diferentes entre si
    for (const [day, description, amount, category, installment] of MONTHLY) {
      if (category === 'renda_extra' && back === 2) continue; // freela não vem todo mês
      const varies = !['salario', 'moradia', 'assinaturas', 'investimentos', 'fatura'].includes(category) && !installment;
      const inst = installment ? installment.replace(/^(\d+)/, n => String(Number(n) + (3 - back))) : undefined;
      transactions.push({
        id: uid(),
        date: `${ym}-${String(day).padStart(2, '0')}`,
        description,
        amount: varies ? Math.round(amount * wobble * 100) / 100 : amount,
        category,
        account: category === 'fatura' || ['salario', 'renda_extra', 'moradia', 'investimentos'].includes(category) ? 'Conta corrente (exemplo)' : 'Cartão de crédito (exemplo)',
        source: 'exemplo',
        installment: inst,
      });
    }
  }
  const deadline = new Date(now.getFullYear() + 1, now.getMonth(), 1);
  return {
    transactions,
    goals: [
      { id: uid(), name: 'Viagem de férias', target: 8000, saved: 1500, deadline: `${deadline.getFullYear()}-${String(deadline.getMonth() + 1).padStart(2, '0')}`, priority: 2 },
    ],
  };
}
