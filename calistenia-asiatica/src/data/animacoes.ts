import type { Animacao } from '../lib/boneco';

/**
 * Ilustrações animadas por exercício (amostra). Chave = id do exercício.
 * Um vídeo ou imagem em src/midia/ com o mesmo id tem prioridade sobre a animação.
 */
export const ANIMACOES: Record<string, Animacao> = {
  // Balanço de braços para frente e para trás, com joelhos quicando
  'shuai-shou': {
    vista: 'lado',
    duracao: 1.8,
    capa: 0.5,
    quadros: [
      { em: 0, pose: { bE: -38, bD: -35, aE: 4, aD: 4 } },
      { em: 0.25, pose: { bE: 2, bD: 4, jE: 18, jD: 18, cE: 7, cD: 11, pE: 0 } },
      { em: 0.5, pose: { bE: 76, bD: 80, aE: 8, aD: 8 } },
      { em: 0.75, pose: { bE: 2, bD: 4, jE: 18, jD: 18, cE: 7, cD: 11 } },
    ],
  },

  // Agachamento com braços à frente; quadril vai para trás e pés ficam parados
  agachamento: {
    vista: 'lado',
    duracao: 2.6,
    capa: 0.5,
    quadros: [
      { em: 0, pose: { bE: 88, bD: 92, aE: 0, aD: 0 } },
      { em: 0.12, pose: { bE: 88, bD: 92, aE: 0, aD: 0 } },
      { em: 0.5, pose: { t: 32, bE: 118, bD: 122, aE: 0, aD: 0, cE: 84, cD: 88, jE: 112, jD: 116, dx: -22 } },
      { em: 0.62, pose: { t: 32, bE: 118, bD: 122, aE: 0, aD: 0, cE: 84, cD: 88, jE: 112, jD: 116, dx: -22 } },
    ],
  },

  // Polichinelo sem salto: passo para o lado alternado, braços sobem
  'polichinelo-sem-salto': {
    vista: 'frente',
    duracao: 2.6,
    capa: 0.25,
    quadros: [
      { em: 0, pose: {} },
      { em: 0.25, pose: { cE: 13, cD: 13, dx: 11, bE: 168, bD: 168, aE: 6, aD: 6 } },
      { em: 0.5, pose: {} },
      { em: 0.75, pose: { cE: 13, cD: 13, dx: -11, bE: 168, bD: 168, aE: 6, aD: 6 } },
    ],
  },

  // Baduanjin 1: mãos sobem do abdômen até o peito e empurram o céu; descem pelas laterais
  'bdj-sustentar-ceu': {
    vista: 'frente',
    duracao: 5,
    capa: 0.55,
    quadros: [
      { em: 0, pose: { bE: 24, bD: 24, aE: -114, aD: -114 } },
      { em: 0.2, pose: { bE: 52, bD: 52, aE: -150, aD: -150 } },
      { em: 0.34, pose: { bE: 125, bD: 125, aE: -100, aD: -100 } },
      { em: 0.46, pose: { bE: 182, bD: 182, aE: 22, aD: 22 } },
      { em: 0.64, pose: { bE: 182, bD: 182, aE: 22, aD: 22 } },
      { em: 0.82, pose: { bE: 95, bD: 95, aE: 0, aD: 0 } },
    ],
  },

  // Marcha no lugar: joelho alto e braço oposto à frente
  'marcha-bracos': {
    vista: 'lado',
    duracao: 1.3,
    capa: 0,
    quadros: [
      { em: 0, pose: { cD: 78, jD: 84, pD: 0, bE: 62, aE: 50, bD: -32, aD: 20 } },
      { em: 0.5, pose: { cE: 78, jE: 84, bD: 62, aD: 50, bE: -32, aE: 20 } },
    ],
  },
};
