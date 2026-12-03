# Lê pra Mim — narrador de documentos

Fotografe ou envie uma conta de luz, bula, carta do banco, cardápio ou placa. O app lê o texto,
identifica o tipo de documento, diz o essencial em 2 a 3 frases e lê tudo em voz alta.

Público: pessoas idosas, com baixa visão, com dislexia ou com pouco tempo para ler.

## Como funciona

1. **Captura** — câmera (`capture="environment"`), foto da galeria, PDF ou texto colado. Também
   recebe texto pelo menu "Compartilhar" do celular quando instalado como app (PWA).
2. **Correção de perspectiva** — o app encontra o papel na foto sozinho e sugere os 4 cantos; a
   pessoa ajusta se precisar e a foto é "escaneada" (homografia + interpolação bilinear).
3. **OCR em português no aparelho** — Tesseract (WebAssembly). O motor e o idioma são servidos
   pelo próprio app (`public/ocr`), sem CDN. **A imagem nunca sai do celular.** PDFs com texto
   usam o texto embutido; páginas escaneadas passam pelo OCR (até 10 páginas).
4. **Tipo e resumo** — classificação por palavras-chave e extração de valor, vencimento,
   referência, consumo (kWh/m³), variação percentual, CPF, linha digitável e Pix. O resumo local
   funciona sem internet e nunca inventa dados.
5. **Leitura em voz alta** — voz nativa do aparelho (Web Speech API, sem custo). Lê frase a
   frase com destaque, permite tocar numa frase para ouvir a partir dela, voltar, avançar,
   pausar e mudar a velocidade. Valores, datas e unidades são lidos por extenso
   ("R$ 187,43" → "187 reais e 43 centavos"). CPF e cartão são lidos só com os últimos dígitos.
6. **Histórico local** — IndexedDB, só texto e resumo (nunca a foto), só neste aparelho.

### Avisos automáticos
- Vencimento já passou, é hoje, amanhã ou nos próximos dias.
- **Possível golpe**: texto que pede senha/código, ou urgência com Pix ou link.
- Bula, receita, exame, multa e documentos jurídicos: aviso reforçado para confirmar com um
  profissional. Todo resumo mostra que pode conter erros e mantém o texto original visível.
- Foto com baixa confiança no OCR: sugere tirar outra foto.

### Resumo com IA (opcional)
Em Ajustes, a pessoa pode colar uma chave gratuita do Gemini (mesmo padrão do Dicta AI). Só o
texto é enviado — com CPF, CNPJ e cartão mascarados — e o resumo local continua valendo se a IA
falhar.

### Acessibilidade
Fonte Atkinson Hyperlegible (feita para baixa visão), 5 tamanhos de texto, temas claro, escuro e
alto contraste (preto e amarelo), espaçamento para dislexia, alvos de toque grandes, foco
anunciado a cada tela, cantos do recorte ajustáveis pelo teclado e respeito a
"reduzir movimento".

## Rodar

Node.js 20+.

```bash
npm install
npm run dev        # copia o motor do OCR para public/ocr e abre http://localhost:5173
npm test           # testes (extração, classificação, resumo, fala, perspectiva)
npm run lint       # checagem de tipos
npm run build      # gera dist/ (app estático; vercel.json pronto)
```

`npm run ocr` copia o Tesseract e o português de `node_modules` para `public/ocr` (fica fora do
git). Para regenerar os ícones PNG: `node scripts/icons.mjs` (precisa do Playwright).

## Estrutura

```
src/
  App.tsx                 fluxo: início → recorte → leitura → resultado
  components/             Home, CropEditor, Processing, ResultView, SettingsView, ui
  lib/
    text.ts               limpeza do OCR e divisão em frases
    extract.ts            valores, datas, vencimento, consumo, máscara de CPF/cartão
    classify.ts           tipos de documento por palavras-chave
    summary.ts            resumo local e alertas (vencimento, golpe, saúde, Justiça)
    speech.ts             normalização para fala e leitor frase a frase
    perspective.ts        detecção do papel, homografia e "escaneamento"
    image.ts / ocr.ts / pdf.ts
    ai.ts                 resumo opcional com Gemini
    history.ts / settings.ts
```

## Próximos passos sugeridos
- Testar com documentos reais de várias distribuidoras, bancos e bulas e ajustar as regras.
- Comparação automática de consumo com a tabela de histórico das contas.
- Plano gratuito com limite mensal + assinatura (o contador pode ficar em `settings`).
- Empacotar para a Play Store com a mesma casca WebView do Dicta AI (`base: './'` já pronto).
