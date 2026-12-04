# Dicta AI — app web

Estúdio de ditado por voz com IA. Você fala do jeito que quiser e o Gemini devolve o texto
limpo (sem "né", "tipo assim", hesitações e autocorreções) no estilo escolhido: chat, e-mail,
tópicos, ata de reunião, literal, LinkedIn ou resumo.

Roda 100% no aparelho: não há servidor. A chave do Gemini fica só no `localStorage` do
navegador (ou do WebView, dentro do APK) e as chamadas vão direto para o Google.

## Rodar localmente

Pré-requisito: Node.js 20+.

```bash
npm install
npm run dev        # http://localhost:5173
```

Na primeira abertura o app pede uma chave gratuita do Gemini (Preferências › Chave da IA,
gerada em https://aistudio.google.com/apikey). Não é preciso `.env`.

## Scripts

| Comando | O que faz |
|---|---|
| `npm run dev` | servidor de desenvolvimento |
| `npm run build` | build de produção em `dist/` (usado pelo APK) |
| `npm run lint` | checagem de tipos (`tsc --noEmit`) |
| `npm test` | testes unitários (Vitest) |

## Estrutura

```
src/
  App.tsx                 junta as peças: abas, modais, botão voltar do Android
  main.tsx                entrada (com ErrorBoundary)
  types/index.ts          tipos e lista única de estilos (DICTATION_MODES)
  hooks/                  useLocalData, useRecorder, useDictation, useErrorBanner, useToast
  lib/
    gemini.ts             ações de IA (transcrever, refinar, comandos)
    ai/                   client (chamada e tentativas), models, prompts, response, config
    modes.ts              rótulos/ícones/cores dos estilos
    native.ts             ponte com o app Android (window.DictaNative)
    useDialog.ts          Esc/foco para modais
  utils/
    speech.ts             gravação (MediaRecorder) e conversão para WAV 16 kHz
    audio.ts              sons e vibração (respeitam as Preferências)
    backup.ts             validação de backup e de dados salvos
    fillers.ts            destaque dos vícios removidos
    pdfExport.ts          exportação em PDF (jsPDF carregado sob demanda)
    stats.ts, id.ts, clipboard.ts
  components/             telas, modais e partes da tela principal
```

Os testes ficam ao lado do código (`*.test.ts`) e cobrem a lógica pura: parse da resposta da
IA, fila de modelos e limites de tentativas, validação de backup, regex de vícios, WAV,
preferências de som/vibração e validação de upload.

## Notas

- As instruções da IA (prompt geral, guia de cada estilo, tom/tamanho), a lista de modelos e as
  regras de modelo aposentado/indisponível ficam em **`../shared/ai-config.json`**, usado pelo
  app (`src/lib/ai/config.ts`) e pelo teclado Android (`AiConfig.java`, lido de dentro do APK).
  Mude só ali.
- Uploads de áudio têm limite de 14 MB (o Gemini aceita ~20 MB por requisição em base64).
- Backups exportados nunca incluem a chave da IA nem o consentimento do teclado; ao importar,
  tudo é validado.
- A fonte (Plus Jakarta Sans, licença OFL) fica em `src/assets/fonts/`: o app não carrega nada
  de servidores externos além da API do Gemini.
