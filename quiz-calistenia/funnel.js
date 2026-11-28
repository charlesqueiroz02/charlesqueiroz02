/*
 * CONTEÚDO DO FUNIL
 * -----------------
 * Tudo o que aparece no quiz mora aqui. O motor (app.js) só lê este objeto.
 *
 * Cada etapa (step) tem uma lista de blocos (layers). Tipos de bloco:
 *   image, text, alert, options, button, loading, height, weight, chart,
 *   metric, cards, checklist, timer, vagas, offer, price, faq, quotes,
 *   bonuses, video, spacer
 *
 * Variáveis: qualquer texto aceita {{nome}}, onde "nome" é o `name` de uma
 * pergunta (ex.: {{idade}}, {{pesoatual}}) ou um valor calculado
 * ({{imc}}, {{datameta}}, {{semanas}}, {{foco}}).
 *
 * Imagens: em `image`/`options` use `src: "assets/minha-foto.webp"`. Sem src,
 * o bloco usa `emoji` como ilustração (útil enquanto você não tem as fotos).
 *
 * Links de checkout: troque os CHECKOUT_* abaixo. As UTMs da URL são
 * repassadas automaticamente para eles.
 */

var CHECKOUT_UNICO = "https://SEU-CHECKOUT.com/plano-unico";
var CHECKOUT_1M = "https://SEU-CHECKOUT.com/plano-1-mes";
var CHECKOUT_3M = "https://SEU-CHECKOUT.com/plano-3-meses";
var CHECKOUT_12M = "https://SEU-CHECKOUT.com/plano-anual";

window.FUNNEL = {
  title: "Calistenia 40+",
  brand: { word: "CALISTENIA", badge: "40+" },
  theme: { accent: "#007aff", heading: "#000000", text: "#545454", bg: "#ffffff" },
  tracking: {
    // ID do Pixel da Meta (deixe vazio para desligar)
    metaPixel: "",
    // Repassa utm_* / fbclid / src / sck para os links de checkout
    forwardParams: true
  },

  steps: [
    /* 1 ─ Idade (capa) */
    {
      id: "idade",
      hideBack: true,
      layers: [
        { type: "hero", kicker: "O método mais simples de", title: "CALISTENIA EM CASA", subtitle: "PARA HOMENS INICIANTES", note: "De acordo com a sua idade" },
        {
          type: "options", name: "idade", layout: "side", sideEmoji: "🥋", sideSrc: "",
          intro: "Selecione sua idade para começar 👇",
          options: [
            { label: "30 - 39 anos", value: "30 a 39 anos" },
            { label: "40 - 49 anos", value: "40 a 49 anos" },
            { label: "50 - 59 anos", value: "50 a 59 anos" },
            { label: "+ 60 anos", value: "mais de 60 anos" }
          ]
        },
        { type: "alert", text: "Faça este teste de 1 minuto e receba um plano específico para a sua idade. No final, você recebe seu diagnóstico grátis." },
        { type: "small", text: "🔒 Suas respostas são privadas. Usamos seus dados apenas para montar o seu plano." },
        { type: "small", text: "Ao continuar, você concorda com os <a href='#'>Termos de Uso</a> e a <a href='#'>Política de Privacidade</a>." }
      ]
    },

    /* 2 ─ Boas-vindas */
    {
      id: "bemvindo",
      layers: [
        { type: "image", emoji: "👬💪👬", src: "", ratio: "4/3" },
        { type: "text", title: "Eles conseguiram e <b>você também pode</b>", text: "Milhares de homens de <b>{{idade}}</b> já começaram a treinar em casa e <b>transformaram o corpo</b> com a calistenia." },
        { type: "button", label: "Continuar" },
        { type: "small", text: "🔥 As vagas para a próxima turma encerram hoje..." }
      ]
    },

    /* 3 ─ Já conhece? */
    {
      id: "conhece",
      layers: [
        { type: "text", title: "Você já experimentou a <b>calistenia?</b>", text: "Você não precisa de experiência, a maioria dos alunos começa do zero." },
        {
          type: "options", name: "experiencia", layout: "side", sideEmoji: "🧘",
          options: [
            { label: "Sim, já pratiquei" },
            { label: "Já ouvi falar" },
            { label: "Nunca fiz, mas tenho interesse" }
          ]
        }
      ]
    },

    /* 4 ─ Ponte: o que é */
    {
      id: "ponte-metodo",
      layers: [
        { type: "text", title: "Este método é <b>diferente da calistenia comum.</b>", text: "São movimentos <b>lentos e controlados</b> que estimulam o corpo de forma inteligente, usando <b>apenas o peso do seu corpo</b>." },
        { type: "image", emoji: "🪑🤸", ratio: "4/3" },
        { type: "alert", text: "Vou te ajudar a entrar em forma em casa, sem equipamentos." },
        { type: "button", label: "CONTINUAR →" }
      ]
    },

    /* 5 ─ Objetivo */
    {
      id: "objetivo",
      layers: [
        { type: "text", title: "Qual objetivo é <b>mais importante</b> pra você hoje?" },
        {
          type: "options", name: "objetivo", layout: "image-list",
          options: [
            { label: "Perder peso e secar a barriga", emoji: "🔥", foco: "queimar gordura e secar a barriga" },
            { label: "Ganhar força e músculos", emoji: "💪", foco: "ganhar força e massa muscular" },
            { label: "Ter mais saúde e disposição", emoji: "⚡", foco: "energia, mobilidade e disposição" }
          ]
        }
      ]
    },

    /* 6 ─ Corpo atual */
    {
      id: "corpo-atual",
      layers: [
        { type: "text", title: "Como você descreveria seu <b>corpo atual</b>?" },
        {
          type: "options", name: "corpoatual", layout: "image-list",
          options: [
            { label: "Magro", emoji: "🧍" },
            { label: "Falso magro", emoji: "🧍‍♂️" },
            { label: "Um pouco acima do peso", emoji: "🙍‍♂️" },
            { label: "Bem acima do peso", emoji: "🫃" }
          ]
        }
      ]
    },

    /* 7 ─ Incômodos (múltipla) */
    {
      id: "incomodo",
      layers: [
        { type: "text", title: "Qual dessas situações mais <b>te incomoda</b> hoje?", text: "Selecione todas as opções aplicáveis." },
        {
          type: "options", name: "incomodos", multiple: true, required: false,
          options: [
            { label: "Estou acima do peso há bastante tempo", emoji: "⚖️" },
            { label: "Meu corpo vive dolorido e travado", emoji: "🤕" },
            { label: "Tenho pouca energia no dia a dia", emoji: "🪫" },
            { label: "Perdi força e firmeza", emoji: "📉" },
            { label: "Não me sinto bem sem camisa", emoji: "😔" }
          ]
        },
        { type: "options", name: "incomodos_nenhum", exclusiveWith: "incomodos", options: [{ label: "Só quero cuidar da saúde", value: "saúde" }] },
        { type: "button", label: "Continuar →" },
        { type: "small", text: "🔒 Seus dados são 100% sigilosos e protegidos" }
      ]
    },

    /* 8 ─ Corpo desejado */
    {
      id: "corpo-desejado",
      layers: [
        { type: "text", title: "Qual é o corpo que você <b>deseja ter</b>?" },
        {
          type: "options", name: "corpodesejado", layout: "grid",
          options: [
            { label: "Magro", emoji: "🏃" },
            { label: "Definido", emoji: "🤸" },
            { label: "Atlético", emoji: "🏋️" },
            { label: "Forte", emoji: "🦍" }
          ]
        }
      ]
    },

    /* 9 ─ Áreas de foco (múltipla, grade) */
    {
      id: "areas",
      layers: [
        { type: "text", title: "Quais áreas você quer <b>focar primeiro</b>?", text: "Escolha todas que se aplicam" },
        {
          type: "options", name: "areas", multiple: true, layout: "grid",
          options: [
            { label: "Peitoral", emoji: "🫁" },
            { label: "Braços", emoji: "💪" },
            { label: "Abdômen", emoji: "🍫" },
            { label: "Pernas", emoji: "🦵" },
            { label: "Costas", emoji: "🏊" },
            { label: "Corpo todo", emoji: "🧍" }
          ]
        },
        { type: "button", label: "Continuar →" }
      ]
    },

    /* 10 ─ Ponte foco */
    {
      id: "ponte-foco",
      layers: [
        { type: "image", emoji: "🏠🎥", ratio: "3/2" },
        { type: "text", title: "Treine com um plano feito <b>para o seu corpo</b>, sem sair de casa", text: "As aulas são em vídeo para você saber exatamente o que fazer. Seu treino será focado em <b>{{foco}}</b>, respeitando o seu ritmo." },
        { type: "button", label: "Continuar →" }
      ]
    },

    /* 11 ─ Ponte 15 min */
    {
      id: "ponte-tempo",
      layers: [
        { type: "image", emoji: "⏱️", ratio: "4/3" },
        { type: "text", title: "Treinos curtos que <b>cabem na sua rotina</b>", text: "Sessões de 10 a 15 minutos, com movimentos controlados que trabalham força, estabilidade e mobilidade ao mesmo tempo." },
        { type: "button", label: "Criar meu treino personalizado →" }
      ]
    },

    /* 12 ─ Frequência */
    {
      id: "frequencia",
      layers: [
        { type: "text", title: "Com que frequência você <b>se exercita</b>?" },
        {
          type: "options", name: "frequencia",
          options: [
            { label: "Quase todos os dias" },
            { label: "Algumas vezes por semana" },
            { label: "Algumas vezes por mês" },
            { label: "Nunca / quase nunca" }
          ]
        }
      ]
    },

    /* 13 ─ Agachamento */
    {
      id: "agachamento",
      layers: [
        { type: "text", title: "Você se sente confortável fazendo <b>agachamentos</b>?" },
        { type: "image", emoji: "🏋️‍♂️", ratio: "16/9" },
        { type: "options", name: "agachamento", options: [{ label: "Não" }, { label: "Sim" }] }
      ]
    },

    /* 14 ─ Flexões */
    {
      id: "flexoes",
      layers: [
        { type: "text", title: "Quantas <b>flexões</b> você consegue fazer seguidas?" },
        { type: "image", emoji: "🤸‍♂️", ratio: "16/9" },
        {
          type: "options", name: "flexoes",
          options: [
            { label: "Não consigo fazer flexões" },
            { label: "1 - 10 flexões" },
            { label: "11 - 20 flexões" },
            { label: "Mais de 20 flexões" }
          ]
        }
      ]
    },

    /* 15 ─ Flexibilidade */
    {
      id: "flexibilidade",
      layers: [
        { type: "text", title: "Quão <b>flexível</b> você é?" },
        { type: "image", emoji: "🙆‍♂️", ratio: "16/9" },
        {
          type: "options", name: "flexibilidade",
          options: [{ label: "Muito flexível" }, { label: "Um pouco flexível" }, { label: "Sou travado" }, { label: "Não tenho certeza" }]
        }
      ]
    },

    /* 16 ─ Dia típico */
    {
      id: "dia",
      layers: [
        { type: "text", title: "Como você descreveria um <b>dia comum</b> seu?" },
        {
          type: "options", name: "dia",
          options: [
            { label: "Fico a maior parte do tempo parado", emoji: "🪑" },
            { label: "Me movimento um pouco", emoji: "👟" },
            { label: "Passo o dia em pé / andando", emoji: "🚶" },
            { label: "Trabalho pesado / muito ativo", emoji: "🏗️" }
          ]
        },
        { type: "alert", icon: "🚨", text: "A maioria dos nossos alunos começou totalmente sedentária." }
      ]
    },

    /* 17 ─ Como o peso muda → biotipo */
    {
      id: "peso-muda",
      layers: [
        { type: "text", title: "E como seu <b>peso</b> costuma mudar?" },
        {
          type: "options", name: "biotipo",
          options: [
            { label: "Engordo fácil, mas emagreço devagar", value: "Endomorfo" },
            { label: "Engordo fácil e emagreço fácil", value: "Mesomorfo" },
            { label: "Tenho dificuldade em ganhar peso", value: "Ectomorfo" }
          ]
        }
      ]
    },

    /* 18 ─ Resultado biotipo */
    {
      id: "biotipo",
      layers: [
        { type: "text", title: "Parece que seu tipo físico é:<br><b>{{biotipo}}</b>" },
        { type: "text", showIf: { biotipo: "Endomorfo" }, text: "Você engorda fácil e demora mais pra emagrecer. Mas isso tem jeito: o plano foi ajustado pro seu tipo de corpo, pra você avançar no seu ritmo." },
        { type: "text", showIf: { biotipo: "Mesomorfo" }, text: "Seu corpo responde rápido ao estímulo certo, tanto pra ganhar quanto pra perder. Com constância, a mudança aparece logo." },
        { type: "text", showIf: { biotipo: "Ectomorfo" }, text: "Pro seu corpo é mais difícil ganhar massa e ver mudança no espelho. Com a rotina certa, isso muda." },
        { type: "image", emoji: "🧬", ratio: "6/5" },
        { type: "button", label: "Continuar →" }
      ]
    },

    /* 19 ─ Orgulho */
    {
      id: "orgulho",
      layers: [
        { type: "text", title: "Quando foi a última vez que <b>sentiu orgulho</b> do seu corpo?" },
        {
          type: "options", name: "orgulho", layout: "side", sideEmoji: "🪞",
          options: [{ label: "Menos de 1 ano atrás" }, { label: "1 - 3 anos atrás" }, { label: "Mais de 3 anos" }, { label: "Nem me lembro" }]
        }
      ]
    },

    /* 20 ─ Dores */
    {
      id: "dores",
      layers: [
        { type: "text", title: "Você sente algum <b class='red'>desconforto</b> ou <b class='red'>dor</b> em alguma destas áreas?", text: "Vamos proteger essas áreas e adaptar os exercícios." },
        {
          type: "options", name: "dor", multiple: true, required: false, layout: "image-list",
          options: [
            { label: "Costas/lombar", emoji: "🧍‍♂️" },
            { label: "Joelhos/pernas", emoji: "🦵" },
            { label: "Ombros/pescoço", emoji: "🤷" }
          ]
        },
        { type: "options", name: "semdor", exclusiveWith: "dor", options: [{ label: "Nenhuma dessas", value: "nenhuma" }] },
        { type: "button", label: "Continuar →" }
      ]
    },

    /* 21 ─ Ponte benefícios */
    {
      id: "ponte-beneficios",
      layers: [
        { type: "image", emoji: "🧘‍♂️", ratio: "5/4" },
        { type: "text", title: "Um plano que <b>respeita o seu corpo</b>", text: "Seu plano inclui <b>exercícios lentos e de baixo impacto</b> que fortalecem o corpo todo sem sobrecarregar as articulações." },
        { type: "alert", tone: "blue", text: "🔵 <b>Movimentos controlados</b> que cuidam de costas, joelhos e ombros." },
        { type: "alert", tone: "red", text: "🔴 <b>Mais mobilidade e flexibilidade</b> sem forçar o corpo." },
        { type: "alert", tone: "gray", text: "⚪ <b>Força real</b> com o peso do próprio corpo." },
        { type: "alert", tone: "yellow", text: "🟡 <b>Respiração e foco</b> para reduzir o estresse." },
        { type: "alert", tone: "green", text: "🟢 <b>Gasto calórico progressivo</b>, junto com alimentação equilibrada." },
        { type: "button", label: "Continuar →" }
      ]
    },

    /* 22 ─ Intensidade */
    {
      id: "intensidade",
      layers: [
        { type: "text", title: "E como você prefere <b>começar</b> seu treino?", text: "Você pode mudar isso depois." },
        {
          type: "options", name: "preferencia",
          options: [
            { label: "Bem leve", emoji: "🌱" },
            { label: "Intermediário", emoji: "🌿" },
            { label: "Mais ativo", emoji: "⚡" },
            { label: "Prefiro que vocês decidam", value: "Personalizado", emoji: "💪" }
          ]
        }
      ]
    },

    /* 23 ─ Ponte intensidade + semanas */
    {
      id: "ponte-semanas",
      layers: [
        { type: "text", title: "Ótimo, a intensidade do seu treino será:<br><b>{{preferencia}}</b>" },
        { type: "alert", text: "Você começa com treinos adaptados ao <b>seu nível atual</b>, com progressão <b>constante</b>." },
        {
          type: "cards", cols: 2,
          items: [
            { emoji: "🌅", title: "SEMANA 1", color: "#e11d48", text: "Corpo começa a <b>despertar</b>. Postura e respiração melhoram." },
            { emoji: "🦴", title: "SEMANA 2", color: "#d97706", text: "<b>Rigidez diminui</b>. Mais disposição no dia a dia." },
            { emoji: "🔥", title: "SEMANA 3", color: "#2563eb", text: "<b>Mais firmeza</b> e resistência nos treinos." },
            { emoji: "🏆", title: "SEMANA 4", color: "#16a34a", text: "<b>Hábito criado</b> e evolução visível na força." }
          ]
        },
        { type: "button", label: "Continuar →" }
      ]
    },

    /* 24 ─ Altura */
    {
      id: "altura",
      layers: [
        { type: "text", title: "Qual é a sua <b>altura</b>?" },
        { type: "height", name: "altura", value: 175 },
        { type: "button", label: "Próximo passo →" },
        { type: "small", text: "☝️ <b>Calculando seu IMC...</b><br>Sua altura nos ajuda a adaptar os movimentos à estrutura do seu corpo." }
      ]
    },

    /* 25 ─ Peso atual */
    {
      id: "peso-atual",
      layers: [
        { type: "text", title: "Qual é o seu <b>peso atual</b>?" },
        { type: "weight", name: "pesoatual", value: 85 },
        { type: "button", label: "Próximo passo →" }
      ]
    },

    /* 26 ─ Peso desejado */
    {
      id: "peso-desejado",
      layers: [
        { type: "text", title: "E qual <b>peso</b> você quer alcançar?" },
        { type: "weight", name: "pesodesejado", valueFrom: "pesoatual", offset: -6 },
        { type: "button", label: "Próximo passo →" }
      ]
    },

    /* 27 ─ Água */
    {
      id: "agua",
      layers: [
        { type: "text", title: "Quanto de <b>água</b> você bebe por dia?" },
        {
          type: "options", name: "agua",
          options: [
            { label: "Só tomo café ou chá", emoji: "☕️" },
            { label: "Menos de 1 litro", emoji: "💧" },
            { label: "1 a 2 litros", emoji: "💦" },
            { label: "Mais de 2 litros", emoji: "🌊" }
          ]
        }
      ]
    },

    /* 28 ─ Sono */
    {
      id: "sono",
      layers: [
        { type: "text", title: "Quantas horas de <b>sono</b> você costuma ter?" },
        {
          type: "options", name: "sono",
          options: [
            { label: "Menos de 5 horas", emoji: "😩" },
            { label: "5 - 6 horas", emoji: "🥱" },
            { label: "7 - 8 horas", emoji: "😴" },
            { label: "Mais de 8 horas", emoji: "🛌" }
          ]
        }
      ]
    },

    /* 29 ─ Alimentação */
    {
      id: "alimentacao",
      layers: [
        { type: "text", title: "Quais são suas <b>preferências alimentares</b>?" },
        {
          type: "options", name: "alimentacao",
          options: [
            { label: "Sem restrições", emoji: "🍽️" },
            { label: "Vegetariano", emoji: "🥗" },
            { label: "Vegano", emoji: "🌱" },
            { label: "Low carb", emoji: "🥩" },
            { label: "Sem lactose / glúten", emoji: "🚫" }
          ]
        }
      ]
    },

    /* 30 ─ Energia */
    {
      id: "energia",
      layers: [
        { type: "text", title: "Como estão seus níveis de <b>energia</b> durante o dia?" },
        {
          type: "options", name: "energia",
          options: [
            { label: "Me sinto exausto a maior parte do tempo", value: "Muito baixo", emoji: "😩" },
            { label: "Fico cansado depois do almoço", value: "Baixo", emoji: "🥱" },
            { label: "Oscila ao longo do dia", value: "Instável", emoji: "🔋" },
            { label: "Tenho energia o dia todo", value: "Alto", emoji: "⚡" }
          ]
        }
      ]
    },

    /* 31 ─ Curva de evolução */
    {
      id: "evolucao",
      layers: [
        { type: "text", title: "É assim que a <b>evolução</b> do seu corpo se parece", text: "Com base nas suas respostas, você tem <b>um ótimo perfil</b> para começar." },
        { type: "curve", label: "Seu nível de condicionamento físico" },
        { type: "button", label: "Concluir meu teste →" }
      ]
    },

    /* 32 ─ Loading */
    {
      id: "loading",
      hideBack: true,
      layers: [
        { type: "loading", title: "Aguarde, estamos criando <b>seu plano personalizado</b>", seconds: 6 },
        { type: "social", big: "Milhares de alunos", sub: "já treinam com o método em casa" }
      ]
    },

    /* 33 ─ Previsão */
    {
      id: "previsao",
      layers: [
        { type: "text", title: "Com base nas suas respostas,<br>prevemos que você alcance <b>{{pesodesejado}} kg</b> por volta de <b>{{datameta}}</b>" },
        { type: "chart" },
        { type: "small", text: "Estimativa de ~0,7 kg/semana, combinando treino e alimentação. Resultados variam de pessoa para pessoa." },
        { type: "text", title: "Plano de <b>{{semanas}} semanas</b> quase pronto!", text: "De acordo com as suas respostas, você está pronto para começar hoje." },
        { type: "button", label: "Continuar →" }
      ]
    },

    /* 34 ─ Perfil (IMC) */
    {
      id: "perfil",
      layers: [
        { type: "text", title: "Seu <b>perfil</b> está pronto:" },
        { type: "metric", title: "Índice de massa corporal", subtitle: "IMC" },
        { type: "alert", showIf: { imcAlto: true }, icon: "⚠️", text: "<b>Riscos de um IMC acima do ideal:</b> pressão alta, maior risco cardíaco, diabetes tipo 2 e dores nas costas e articulações." },
        { type: "alert", text: "⚡ Nível de energia: <b>{{energia}}</b>" },
        { type: "alert", text: "🎯 Objetivo: <b>{{objetivo}}</b>" },
        { type: "alert", text: "💪 Potencial de transformação: <b>Alto</b>" },
        { type: "button", label: "Continuar →" }
      ]
    },

    /* 35 ─ Ponte vitalidade */
    {
      id: "ponte-vitalidade",
      layers: [
        { type: "image", emoji: "🔥", ratio: "4/3" },
        { type: "text", title: "Mais <b>energia e disposição</b> depois dos 40 🔥", text: "Treino de força regular, sono de qualidade e boa alimentação são a base da vitalidade masculina em qualquer idade." },
        { type: "alert", icon: "ℹ️", text: "Sem remédios e sem promessas milagrosas: um método simples para você manter a constância." },
        { type: "button", label: "QUERO COMEÇAR AGORA →" }
      ]
    },

    /* 36 ─ Confiança */
    {
      id: "confianca",
      layers: [
        { type: "text", title: "Quão confiante você está em entrar em forma até <b>{{datameta}}</b>?" },
        {
          type: "options", name: "confianca",
          options: [
            { label: "Muito, eu sei que consigo!", emoji: "🚀" },
            { label: "Estou disposto a tentar algo novo!", emoji: "✅" },
            { label: "Tenho receio, mas quero tentar", emoji: "🤔" }
          ]
        }
      ]
    },

    /* 37 ─ Quase pronto */
    {
      id: "quase-pronto",
      layers: [
        { type: "text", title: "Seu plano está <b>quase pronto!</b>" },
        { type: "image", emoji: "📋✅", ratio: "16/9" },
        { type: "button", label: "CONTINUAR" }
      ]
    },

    /* 38 ─ Página de vendas com vídeo (VSL) */
    {
      id: "vsl",
      final: true,
      layers: [
        { type: "text", title: "Seu plano está <b>pronto!</b>", text: "Assista ao vídeo abaixo e veja exatamente como funciona." },
        // Use `src` para um .mp4 próprio, ou `embed` para um iframe (YouTube, Vimeo, Panda, VTurb...)
        { type: "video", src: "", embed: "", poster: "", delayCta: 0 },
        { type: "button", label: "Obter meu plano personalizado agora", href: CHECKOUT_UNICO, pulse: true },
        { type: "vagas", start: 6, steps: [{ after: 7000, value: 5 }, { after: 17000, value: 4 }], text: "⚠️ Restam apenas {n} vagas com este valor" },
        { type: "spacer", size: 32 },
        { type: "text", title: "O que você <b>vai receber</b>" },
        { type: "alert", icon: "✅", text: "<b>Plano personalizado de calistenia:</b> treinos curtos, adaptados ao seu nível e ao objetivo escolhido no teste." },
        { type: "alert", icon: "✅", text: "<b>Desafio de {{semanas}} semanas:</b> cronograma diário, simples e progressivo." },
        { type: "alert", icon: "✅", text: "<b>Guia alimentar:</b> refeições práticas adaptadas às suas preferências alimentares." },
        { type: "alert", icon: "✅", text: "<b>Protocolo articular:</b> exercícios de baixo impacto para joelhos, costas e ombros." },
        { type: "alert", icon: "✅", text: "<b>Rotina de sono e recuperação</b> para mais energia no dia a dia." },
        { type: "spacer", size: 32 },
        { type: "offer", de: "R$197,00", por: "R$47,90", sub: "Pagamento único • Acesso completo ao programa", selo: "🔒 Compra 100% segura • 30 dias de garantia" },
        { type: "button", label: "Obter meu plano personalizado agora", href: CHECKOUT_UNICO },
        { type: "spacer", size: 32 },
        { type: "text", title: "+ BÔNUS <b>EXCLUSIVOS</b>", text: "Materiais complementares inclusos hoje, sem custo adicional." },
        {
          type: "bonuses",
          items: [
            { icon: "🌙", title: "ROTINA NOTURNA DE 3 MINUTOS", text: "Sequência de relaxamento antes de dormir para melhorar a qualidade do sono." },
            { icon: "🥗", title: "CARDÁPIO PRÁTICO", text: "Receitas simples, com ingredientes de supermercado." },
            { icon: "🧘", title: "MOBILIDADE MATINAL", text: "5 minutos ao acordar para soltar o corpo." },
            { icon: "📈", title: "PLANILHA DE EVOLUÇÃO", text: "Acompanhe peso, medidas e repetições semana a semana." }
          ]
        },
        { type: "spacer", size: 32 },
        { type: "guarantee", days: 30 },
        { type: "spacer", size: 32 },
        { type: "text", title: "Perguntas <b>frequentes</b>" },
        {
          type: "faq",
          items: [
            { q: "🟢 Nunca fiz calistenia, é para iniciantes?", a: "Sim. Os movimentos são simples, explicados passo a passo em vídeo e adaptados ao seu nível." },
            { q: "🟢 Preciso de equipamentos?", a: "Não. Você usa apenas o peso do corpo. No máximo, uma cadeira e um tapete." },
            { q: "🟢 Quanto tempo por dia?", a: "Entre 10 e 15 minutos por dia já é suficiente para começar." },
            { q: "🟢 Como recebo o acesso?", a: "Logo após a confirmação do pagamento, você recebe o acesso no seu e-mail." },
            { q: "🟢 E se eu não gostar?", a: "Você tem 30 dias de garantia. Se não gostar, devolvemos 100% do valor." }
          ]
        },
        { type: "spacer", size: 24 },
        { type: "offer", de: "R$197,00", por: "R$47,90", sub: "Pagamento único • Acesso completo ao programa", selo: "🔒 Compra 100% segura • 30 dias de garantia" },
        { type: "button", label: "Obter meu plano personalizado agora", href: CHECKOUT_UNICO },
        { type: "small", text: "© 2026 — Todos os direitos reservados. Este produto não substitui orientação médica." }
      ]
    },

    /* 39 ─ Página alternativa com 3 planos (use como destino em vez da VSL, se quiser) */
    {
      id: "planos",
      final: true,
      layers: [
        { type: "text", title: "✅ Seu plano personalizado foi <b>gerado com sucesso</b>" },
        { type: "alert", icon: "🎊", text: "<b>Você ganhou um desconto especial</b> válido nos próximos minutos. Desconto expira em:" },
        { type: "timer", seconds: 900 },
        { type: "text", title: "Garanta agora seu plano 👇", text: "Não é assinatura, você paga uma única vez." },
        { type: "price", group: "plano", title: "Plano de 1 mês", de: "R$ 97,00", por: "R$ 47,00", perDay: "R$ 1,57", href: CHECKOUT_1M },
        { type: "price", group: "plano", title: "Plano de 3 meses", de: "R$ 147,00", por: "R$ 77,00", perDay: "R$ 0,86", href: CHECKOUT_3M, featured: "⭐ MELHOR PLANO PARA O SEU OBJETIVO ⭐", selected: true },
        { type: "price", group: "plano", title: "Plano anual", de: "R$ 297,00", por: "R$ 97,00", perDay: "R$ 0,27", href: CHECKOUT_12M, featured: "🔥 MAIOR ECONOMIA" },
        { type: "button", label: "👉 QUERO MEU PLANO →", hrefFrom: "plano", pulse: true },
        { type: "alert", icon: "🛡️", text: "Seu investimento está protegido: 30 dias de garantia com reembolso total." },
        { type: "spacer", size: 24 },
        { type: "text", title: "O que <b>dizem os alunos</b>" },
        {
          type: "quotes",
          // Substitua por depoimentos REAIS e autorizados dos seus alunos.
          items: [
            { name: "Aluno 1 (exemplo)", rate: 5, text: "Substitua este texto por um depoimento real de um aluno." },
            { name: "Aluno 2 (exemplo)", rate: 5, text: "Substitua este texto por um depoimento real de um aluno." }
          ]
        },
        { type: "guarantee", days: 30 },
        { type: "checklist", title: "O que esperar nas próximas semanas", items: ["Semana 1 — adaptação e técnica", "Semana 2 — mais mobilidade, menos rigidez", "Semana 3 — mais força e resistência", "Semana 4 — hábito consolidado"] }
      ]
    }
  ]
};
