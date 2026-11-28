# Quiz Calistenia 40+

Funil de quiz no estilo "teste de 1 minuto → diagnóstico → VSL/oferta", feito em
HTML + CSS + JS puro (sem build, sem dependências). Ele reproduz a estrutura e a
mecânica do funil de referência: 39 etapas, barra de progresso, perguntas com
avanço automático, régua de altura e peso, IMC, gráfico de previsão, loading,
página com vídeo e oferta, e página com 3 planos.

## Rodar localmente

```bash
cd quiz-calistenia
python3 -m http.server 8080
# abra http://localhost:8080
```

## Publicar na Vercel

Importe o repositório na Vercel e defina **Root Directory = `quiz-calistenia`**.
Não precisa de build command (é um site estático).

## Arquivos

| Arquivo      | O que é |
|--------------|---------|
| `funnel.js`  | **Todo o conteúdo**: etapas, perguntas, textos, preços, links de checkout, pixel. É o único arquivo que você precisa editar. |
| `app.js`     | O motor: renderiza as etapas, guarda as respostas, calcula IMC/meta e repassa as UTMs. |
| `styles.css` | Visual (cores, botões, cards). A cor principal vem de `theme.accent` no `funnel.js`. |
| `assets/`    | Coloque aqui suas imagens e use `src: "assets/arquivo.webp"` nos blocos. |

## O que configurar antes de subir tráfego

1. **Checkout**: troque `CHECKOUT_UNICO`, `CHECKOUT_1M`, `CHECKOUT_3M` e `CHECKOUT_12M` no topo do `funnel.js`.
2. **Vídeo (VSL)**: na etapa `vsl`, preencha `embed` (iframe do Panda, VTurb, YouTube...) ou `src` (um .mp4).
3. **Pixel da Meta**: `tracking.metaPixel`. Eventos enviados: `PageView`, `QuizStep` (cada etapa), `Lead` (na tela de loading) e `InitiateCheckout` (clique no checkout).
4. **Imagens**: cada bloco `image` e cada opção aceita `src`. Sem `src`, aparece um emoji no lugar.
5. **Depoimentos**: os da página `planos` são exemplos. Use apenas depoimentos reais e autorizados.

## Recursos do motor

- **Variáveis** em qualquer texto: `{{idade}}`, `{{biotipo}}`, `{{pesoatual}}`, `{{pesodesejado}}`, `{{imc}}`, `{{semanas}}`, `{{datameta}}`, `{{foco}}`, ou o `name` de qualquer pergunta.
- **Condicional**: `showIf: { biotipo: "Endomorfo" }` mostra o bloco só para essa resposta.
- **Escolha única** avança sozinha; **múltipla** (`multiple: true`) exige o botão Continuar. `exclusiveWith` cria a opção "Nenhuma dessas".
- **Meta de peso**: calculada a ~0,7 kg/semana (mínimo 4 semanas), gerando a data e o número de semanas do plano.
- **UTMs**: `utm_*`, `fbclid`, `gclid`, `src`, `sck` e `xcod` da URL são repassados para os links de checkout.
- **Progresso salvo** no navegador: se a pessoa fechar e voltar, continua de onde parou.
- **Atalhos de teste**: `?step=vsl`, `?step=planos`, `?step=reset`.
- **Trocar a página final**: por padrão o quiz termina na VSL. Para terminar na página de 3 planos, adicione `next: "planos"` na etapa `quase-pronto`.

## Tipos de bloco

`hero`, `image`, `text`, `small`, `alert`, `options`, `button`, `loading`, `social`,
`height`, `weight`, `curve`, `chart`, `metric`, `cards`, `checklist`, `timer`,
`vagas`, `video`, `offer`, `price`, `bonuses`, `guarantee`, `faq`, `quotes`, `spacer`.

---

# App de membros (`/app`)

A área do aluno depois da compra, em `https://SEU-DOMINIO/app/`. É um app instalável
no celular (PWA), feito com base no que o funil promete entregar e no mockup do
aplicativo exibido na página de vendas.

**O que tem:**

- **Login** por nome + e-mail.
- **Plano automático**: reaproveita as respostas do quiz (mesmo domínio). Se o aluno não fez o quiz neste aparelho, responde 5 perguntas rápidas.
- **Desafio de 28 dias**: 4 semanas com progressão (mais tempo sob tensão e mais séries a cada semana), alternando Superior, Inferior, Corpo todo e Mobilidade.
- **Adaptação por dor**: quem marcou costas, joelhos ou ombros no quiz recebe substitutos de baixo impacto automaticamente.
- **Player de treino** igual ao mockup: exercício atual, músculos, tempo total, contagem regressiva, série 1/3, pausar, voltar/próximo, bipes nos 3 últimos segundos, vibração e tela sempre acesa.
- **Biblioteca de 28 exercícios** com passo a passo, dica e versão mais fácil.
- **Bônus**: rotina noturna, mobilidade matinal e alívio das costas (guiadas no player), guia alimentar por preferência, planilha de evolução e suporte por WhatsApp.
- **Progresso**: registro de peso com gráfico e meta, sequência de dias, treinos e minutos.
- **Modo escuro** e funcionamento offline depois da primeira visita.

**Configurar** em `app/data.js`:

- `supportWhatsApp`: número do suporte.
- Exercícios: preencha `video` (mp4 em loop, sem som) ou `img` em cada exercício para trocar o emoji por um vídeo seu.
- Treinos, semanas, bônus e cardápios: tudo no mesmo arquivo.

**Página de obrigado do checkout**: configure na Kirvano/Lastlink o redirecionamento
pós-compra para `https://SEU-DOMINIO/app/`.

**Controle de acesso:** este é um site estático. Qualquer pessoa com o link consegue
entrar (o progresso fica salvo no aparelho). Para liberar só para compradores, o
caminho é: webhook da plataforma de pagamento → banco de dados (ex.: Supabase) →
login por link mágico no e-mail. A lista `allowedEmails` em `data.js` serve só como
bloqueio simples enquanto isso não existe.
