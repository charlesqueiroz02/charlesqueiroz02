/*
 * CONTEÚDO DO APP DE MEMBROS
 * --------------------------
 * Exercícios, montagem do programa de 28 dias, guia alimentar e bônus.
 * Para usar vídeos/fotos próprios, preencha `video` (mp4) ou `img` em cada exercício.
 */
window.APP_CONFIG = {
  name: "Calistenia 40+",
  supportWhatsApp: "5500000000000", // número com DDI+DDD, só dígitos
  supportMessage: "Olá! Sou aluno do Calistenia 40+ e tenho uma dúvida.",
  // Lista de e-mails liberados. Vazia = qualquer e-mail entra (modo demonstração).
  // Para controle real de acesso, use o webhook da plataforma de pagamento (ver README).
  allowedEmails: []
};

/* nível → segundos de trabalho e descanso */
window.LEVELS = {
  "Bem leve":      { work: 25, rest: 20, sets: 2 },
  "Intermediário": { work: 30, rest: 15, sets: 3 },
  "Mais ativo":    { work: 40, rest: 15, sets: 3 },
  "Personalizado": { work: 30, rest: 15, sets: 3 }
};

/*
 * EXERCÍCIOS
 * tags: impacto nos joelhos (knee) / lombar (back) / ombro (shoulder) para trocar
 * automaticamente quando o aluno marcou dor nessas áreas no quiz.
 */
window.EXERCISES = {
  flexao_cadeira: {
    name: "Flexão na cadeira", muscles: "Peito, ombros e tríceps", emoji: "🪑", area: "Peitoral", avoid: ["shoulder"], alt: "flexao_parede",
    steps: ["Apoie as mãos no assento da cadeira (encostada na parede), na largura dos ombros.", "Afaste os pés até o corpo formar uma linha reta.", "Desça o peito em direção ao assento em 3 segundos.", "Empurre de volta, soltando o ar."],
    tip: "Mantenha o abdômen firme: o quadril não pode cair.", easier: "Use uma superfície mais alta, como uma mesa ou a parede."
  },
  flexao_parede: {
    name: "Flexão na parede", muscles: "Peito e braços", emoji: "🧱", area: "Peitoral",
    steps: ["Fique de frente para a parede, a um braço de distância.", "Apoie as mãos na altura do peito.", "Leve o peito em direção à parede devagar.", "Empurre de volta."],
    tip: "Quanto mais longe os pés, mais difícil.", easier: "Aproxime os pés da parede."
  },
  paralela_cadeira: {
    name: "Paralela na cadeira", muscles: "Tríceps, peito e ombros", emoji: "🪑", area: "Braços", avoid: ["shoulder"], alt: "extensao_triceps_chao",
    steps: ["Sente na ponta da cadeira e apoie as mãos ao lado do quadril.", "Deslize o quadril para fora do assento, joelhos dobrados.", "Dobre os cotovelos até cerca de 90°, apontando para trás.", "Empurre de volta estendendo os braços."],
    tip: "Ombros longe das orelhas durante todo o movimento.", easier: "Aproxime os pés da cadeira."
  },
  extensao_triceps_chao: {
    name: "Tríceps no chão", muscles: "Tríceps", emoji: "💪", area: "Braços",
    steps: ["Sente no chão com as mãos apoiadas atrás do corpo, dedos para frente.", "Dobre e estenda os cotovelos devagar.", "Mantenha o peito aberto."],
    tip: "Movimento curto e controlado.", easier: "Faça metade da amplitude."
  },
  remada_toalha: {
    name: "Remada com toalha na porta", muscles: "Costas e bíceps", emoji: "🚪", area: "Costas",
    steps: ["Passe uma toalha pela maçaneta de uma porta bem fechada e segure as pontas.", "Incline o corpo para trás com os braços estendidos.", "Puxe o peito em direção à porta juntando as escápulas.", "Volte devagar."],
    tip: "Confira se a porta está trancada e firme antes de começar.", easier: "Fique mais em pé (menos inclinado)."
  },
  superman: {
    name: "Superman", muscles: "Lombar e glúteos", emoji: "🦸", area: "Costas", avoid: ["back"], alt: "bird_dog",
    steps: ["Deite de barriga para baixo, braços estendidos à frente.", "Eleve braços e pernas alguns centímetros do chão.", "Segure 2 segundos e desça."],
    tip: "Olhe para o chão para não forçar o pescoço.", easier: "Eleve só os braços ou só as pernas."
  },
  bird_dog: {
    name: "Bird-dog (quatro apoios)", muscles: "Core e lombar", emoji: "🐕", area: "Abdômen",
    steps: ["Fique em quatro apoios: mãos abaixo dos ombros, joelhos abaixo do quadril.", "Estenda o braço direito e a perna esquerda ao mesmo tempo.", "Segure 2 segundos, volte e troque o lado."],
    tip: "Imagine um copo d'água nas suas costas: não deixe cair.", easier: "Estenda só a perna."
  },
  agachamento_cadeira: {
    name: "Agachamento na cadeira", muscles: "Coxas e glúteos", emoji: "🪑", area: "Pernas", avoid: ["knee"], alt: "ponte_gluteo",
    steps: ["Fique de pé na frente da cadeira, pés na largura do quadril.", "Leve o quadril para trás até encostar levemente no assento.", "Suba empurrando o chão com os calcanhares."],
    tip: "Joelhos apontando na direção dos pés.", easier: "Sente-se completamente e levante."
  },
  avanco: {
    name: "Avanço alternado", muscles: "Coxas e glúteos", emoji: "🚶", area: "Pernas", avoid: ["knee"], alt: "elevacao_quadril_unilateral",
    steps: ["De pé, dê um passo à frente.", "Desça até os dois joelhos formarem cerca de 90°.", "Volte e troque a perna."],
    tip: "Segure no encosto da cadeira para ter equilíbrio.", easier: "Passo curto e descida menor."
  },
  ponte_gluteo: {
    name: "Ponte de glúteo", muscles: "Glúteos e posterior", emoji: "🌉", area: "Pernas",
    steps: ["Deite de barriga para cima, joelhos dobrados, pés no chão.", "Eleve o quadril até alinhar joelhos, quadril e ombros.", "Aperte os glúteos 2 segundos no topo e desça devagar."],
    tip: "Empurre pelos calcanhares.", easier: "Diminua a altura da subida."
  },
  elevacao_quadril_unilateral: {
    name: "Ponte unilateral", muscles: "Glúteos", emoji: "🌉", area: "Pernas",
    steps: ["Na posição de ponte, estenda uma perna.", "Suba e desça o quadril com a outra.", "Troque o lado na metade do tempo."],
    tip: "Quadril nivelado, sem girar.", easier: "Volte à ponte com as duas pernas."
  },
  panturrilha: {
    name: "Elevação de panturrilha", muscles: "Panturrilhas", emoji: "🦶", area: "Pernas",
    steps: ["De pé, segurando no encosto da cadeira.", "Suba na ponta dos pés.", "Desça devagar em 3 segundos."],
    tip: "Amplitude máxima, sem pressa.", easier: "Faça sentado."
  },
  cadeira_parede: {
    name: "Cadeirinha na parede", muscles: "Coxas", emoji: "🧱", area: "Pernas", avoid: ["knee"], alt: "ponte_gluteo",
    steps: ["Encoste as costas na parede.", "Deslize até os joelhos ficarem a 90° (ou menos).", "Segure a posição respirando."],
    tip: "Joelhos atrás da ponta dos pés.", easier: "Desça só um pouco."
  },
  prancha: {
    name: "Prancha", muscles: "Abdômen e core", emoji: "📏", area: "Abdômen", avoid: ["back"], alt: "dead_bug",
    steps: ["Apoie antebraços e pontas dos pés no chão.", "Alinhe cabeça, quadril e calcanhares.", "Segure contraindo abdômen e glúteos."],
    tip: "Não prenda a respiração.", easier: "Apoie os joelhos no chão."
  },
  prancha_lateral: {
    name: "Prancha lateral", muscles: "Oblíquos", emoji: "📐", area: "Abdômen",
    steps: ["Deite de lado, apoiado no antebraço.", "Eleve o quadril formando uma linha reta.", "Troque o lado na metade do tempo."],
    tip: "Cotovelo exatamente abaixo do ombro.", easier: "Joelho de baixo apoiado."
  },
  dead_bug: {
    name: "Dead bug", muscles: "Abdômen profundo", emoji: "🪲", area: "Abdômen",
    steps: ["Deite de barriga para cima, braços para o teto, joelhos a 90°.", "Estenda um braço e a perna oposta devagar.", "Volte e troque o lado."],
    tip: "Lombar sempre encostada no chão.", easier: "Mova só as pernas."
  },
  abdominal_sentado: {
    name: "Elevação de joelhos sentado", muscles: "Abdômen inferior", emoji: "🪑", area: "Abdômen",
    steps: ["Sente na ponta da cadeira, mãos no assento.", "Incline levemente o tronco para trás.", "Traga os joelhos em direção ao peito e volte."],
    tip: "Solte o ar ao subir os joelhos.", easier: "Um joelho por vez."
  },
  escalador_lento: {
    name: "Escalador lento", muscles: "Core e ombros", emoji: "⛰️", area: "Abdômen", avoid: ["shoulder"], alt: "dead_bug",
    steps: ["Em posição de prancha alta (mãos no chão ou na cadeira).", "Traga um joelho em direção ao peito devagar.", "Volte e alterne."],
    tip: "Quadril baixo e estável.", easier: "Mãos apoiadas na cadeira."
  },
  polichinelo_sem_salto: {
    name: "Polichinelo sem salto", muscles: "Corpo todo (aquecimento)", emoji: "🙆", area: "Corpo todo",
    steps: ["Dê um passo para o lado enquanto eleva os braços.", "Volte ao centro e troque o lado.", "Mantenha um ritmo constante."],
    tip: "Ótimo para aquecer sem impacto.", easier: "Braços só até a altura dos ombros."
  },
  marcha_parada: {
    name: "Marcha parada", muscles: "Aquecimento", emoji: "🥁", area: "Corpo todo",
    steps: ["Marche no lugar elevando bem os joelhos.", "Balance os braços.", "Respire pelo nariz."],
    tip: "Aumente o ritmo aos poucos.", easier: "Joelhos mais baixos."
  },
  rotacao_tronco: {
    name: "Rotação de tronco", muscles: "Mobilidade da coluna", emoji: "🔄", area: "Costas",
    steps: ["De pé ou sentado, braços cruzados no peito.", "Gire o tronco para um lado, depois para o outro.", "Movimento suave, sem tranco."],
    tip: "O quadril fica parado.", easier: "Amplitude menor."
  },
  gato_vaca: {
    name: "Gato-vaca", muscles: "Mobilidade da coluna", emoji: "🐈", area: "Costas",
    steps: ["Em quatro apoios.", "Arredonde as costas olhando para o umbigo (gato).", "Depois afunde as costas olhando para frente (vaca)."],
    tip: "Sincronize com a respiração.", easier: "Amplitude menor."
  },
  quadril_90_90: {
    name: "Mobilidade de quadril 90/90", muscles: "Quadril", emoji: "🦵", area: "Pernas",
    steps: ["Sente com as duas pernas dobradas a 90° para o mesmo lado.", "Gire os joelhos para o outro lado sem tirar os pés do chão.", "Alterne devagar."],
    tip: "Use as mãos no chão como apoio.", easier: "Encoste as costas na parede."
  },
  alongamento_posterior: {
    name: "Alongamento posterior", muscles: "Posterior da coxa", emoji: "🙇", area: "Pernas",
    steps: ["Sente na ponta da cadeira com uma perna estendida.", "Incline o tronco à frente com a coluna reta.", "Troque a perna na metade do tempo."],
    tip: "Sinta alongar, nunca dor.", easier: "Dobre levemente o joelho."
  },
  alongamento_peito: {
    name: "Alongamento de peito na porta", muscles: "Peito e ombros", emoji: "🚪", area: "Peitoral",
    steps: ["Apoie o antebraço no batente da porta.", "Dê um passo à frente até sentir o peito alongar.", "Troque o lado na metade do tempo."],
    tip: "Ombro relaxado.", easier: "Cotovelo mais baixo."
  },
  respiracao: {
    name: "Respiração diafragmática", muscles: "Relaxamento", emoji: "🌬️", area: "Corpo todo",
    steps: ["Deite ou sente confortável, uma mão na barriga.", "Inspire pelo nariz em 4 segundos enchendo a barriga.", "Solte o ar pela boca em 6 segundos."],
    tip: "Expirar mais longo que inspirar acalma o corpo.", easier: "—"
  },
  crianca: {
    name: "Postura da criança", muscles: "Lombar e ombros", emoji: "🧎", area: "Costas",
    steps: ["Ajoelhe e sente sobre os calcanhares.", "Leve o tronco à frente com os braços estendidos.", "Respire fundo e relaxe."],
    tip: "Afaste os joelhos se sentir desconforto.", easier: "Coloque uma almofada sob o quadril."
  }
};

/* MODELOS DE TREINO (a ordem é a ordem do treino) */
window.WORKOUTS = {
  A: { title: "Superior + Core", emoji: "💪", warmup: ["polichinelo_sem_salto", "rotacao_tronco"], main: ["flexao_cadeira", "remada_toalha", "paralela_cadeira", "prancha", "superman"], cooldown: ["alongamento_peito"] },
  B: { title: "Inferior + Abdômen", emoji: "🦵", warmup: ["marcha_parada", "quadril_90_90"], main: ["agachamento_cadeira", "ponte_gluteo", "avanco", "dead_bug", "panturrilha"], cooldown: ["alongamento_posterior"] },
  C: { title: "Corpo todo", emoji: "🔥", warmup: ["polichinelo_sem_salto", "marcha_parada"], main: ["agachamento_cadeira", "flexao_cadeira", "escalador_lento", "cadeira_parede", "abdominal_sentado", "prancha_lateral"], cooldown: ["gato_vaca"] },
  M: { title: "Mobilidade e recuperação", emoji: "🧘", warmup: [], main: ["gato_vaca", "quadril_90_90", "rotacao_tronco", "alongamento_posterior", "alongamento_peito", "crianca", "respiracao"], cooldown: [], mobility: true }
};
/* Semana-padrão (repetida 4x com progressão) */
window.WEEK_PATTERN = ["A", "B", "M", "C", "A", "B", "M"];

window.WEEK_THEMES = [
  { title: "Semana 1 — Adaptação", text: "Aprender os movimentos com calma e técnica." },
  { title: "Semana 2 — Mobilidade", text: "Menos rigidez e mais disposição no dia a dia." },
  { title: "Semana 3 — Força", text: "Mais tempo sob tensão e mais firmeza." },
  { title: "Semana 4 — Consolidação", text: "Hábito criado e evolução visível na força." }
];

/* BÔNUS: rotinas guiadas usam o mesmo player de treino */
window.BONUS_ROUTINES = {
  noturna: { title: "Rotina noturna de 3 minutos", emoji: "🌙", text: "Relaxamento antes de dormir para melhorar a qualidade do sono.", list: ["respiracao", "crianca", "gato_vaca", "respiracao"], work: 40, rest: 5, sets: 1 },
  matinal: { title: "Mobilidade matinal", emoji: "☀️", text: "5 minutos ao acordar para soltar o corpo.", list: ["marcha_parada", "rotacao_tronco", "gato_vaca", "quadril_90_90", "alongamento_posterior", "alongamento_peito"], work: 40, rest: 10, sets: 1 },
  costas: { title: "Alívio para as costas", emoji: "🧍", text: "Sequência suave para quem passa o dia sentado.", list: ["gato_vaca", "bird_dog", "crianca", "ponte_gluteo", "rotacao_tronco"], work: 40, rest: 10, sets: 1 }
};

/* GUIA ALIMENTAR por preferência (resposta "alimentacao" do quiz) */
window.NUTRITION = {
  base: [
    "Monte o prato assim: metade verduras e legumes, 1/4 proteína, 1/4 carboidrato.",
    "Beba água ao longo do dia (meta: 35 ml por kg de peso).",
    "Inclua proteína em todas as refeições principais.",
    "Prefira comida de verdade: menos ultraprocessados, refrigerante e álcool.",
    "Não precisa cortar nada radicalmente: consistência ganha de perfeição."
  ],
  menus: {
    "Sem restrições": [
      { meal: "Café da manhã", emoji: "🍳", items: "2 ovos mexidos, 1 fatia de pão integral, 1 fruta, café sem açúcar" },
      { meal: "Almoço", emoji: "🍛", items: "Arroz (4 col.), feijão (1 concha), frango grelhado, salada à vontade" },
      { meal: "Lanche", emoji: "🥛", items: "Iogurte natural com aveia ou 1 punhado de castanhas" },
      { meal: "Jantar", emoji: "🐟", items: "Peixe ou carne magra, legumes refogados, batata-doce" }
    ],
    "Vegetariano": [
      { meal: "Café da manhã", emoji: "🍳", items: "Omelete de 2 ovos com queijo branco, 1 fruta" },
      { meal: "Almoço", emoji: "🥗", items: "Arroz, feijão ou lentilha, ovo cozido, salada e legumes" },
      { meal: "Lanche", emoji: "🥛", items: "Iogurte com fruta ou pasta de amendoim com banana" },
      { meal: "Jantar", emoji: "🍲", items: "Grão-de-bico refogado, legumes e quinoa ou arroz" }
    ],
    "Vegano": [
      { meal: "Café da manhã", emoji: "🥣", items: "Mingau de aveia com banana e pasta de amendoim" },
      { meal: "Almoço", emoji: "🥗", items: "Arroz, feijão, tofu grelhado, salada e legumes" },
      { meal: "Lanche", emoji: "🥜", items: "Castanhas e 1 fruta" },
      { meal: "Jantar", emoji: "🍲", items: "Lentilha ou grão-de-bico, legumes assados, batata-doce" }
    ],
    "Low carb": [
      { meal: "Café da manhã", emoji: "🍳", items: "3 ovos com queijo e tomate, café" },
      { meal: "Almoço", emoji: "🥩", items: "Carne ou frango, salada grande com azeite, legumes" },
      { meal: "Lanche", emoji: "🧀", items: "Queijo branco ou castanhas" },
      { meal: "Jantar", emoji: "🐟", items: "Peixe com legumes refogados" }
    ],
    "Sem lactose / glúten": [
      { meal: "Café da manhã", emoji: "🍳", items: "Ovos mexidos, tapioca, 1 fruta" },
      { meal: "Almoço", emoji: "🍛", items: "Arroz, feijão, frango, salada" },
      { meal: "Lanche", emoji: "🍌", items: "Fruta com pasta de amendoim" },
      { meal: "Jantar", emoji: "🐟", items: "Peixe, legumes e mandioca ou batata" }
    ]
  }
};
