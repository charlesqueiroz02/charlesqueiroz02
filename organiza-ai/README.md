# Organiza AI: organizador financeiro pessoal com IA

Você envia o **extrato do banco ou a fatura do cartão** (PDF, foto, CSV ou OFX). A IA lê os lançamentos e o app:

1. separa tudo por categoria e aprende com cada correção sua;
2. compara seus gastos com o **método de organização** que você escolher;
3. propõe **realocações** (de onde tirar, para onde mandar e quanto por mês);
4. acompanha seus **objetivos** e sugere novos, começando pela reserva de emergência;
5. mostra tudo em **gráficos**;
6. tem um **assistente de conversa** que consulta e organiza o app por você (sempre pedindo sua confirmação antes de mudar algo).

> Ferramenta educativa. Nada aqui é recomendação de investimento.

## Telas

| Tela | O que faz |
|---|---|
| **Painel** | Receitas, despesas, saldo e taxa de poupança, de todas as contas juntas ou de uma só. O quadro **Por banco e cartão** mostra quanto entra e sai em cada um e avisa os meses que ficaram sem importar. Gráficos de receitas x despesas por mês, saldo acumulado, gasto por categoria e divisão em grupos (essenciais, estilo de vida, futuro). Mostra onde você mais gasta e as parcelas em andamento |
| **Importar** | **Conectar banco (Open Finance)** traz conta e cartão direto do banco. Ou arraste PDF/foto (lidos pela IA) ou CSV/OFX (lidos no próprio aparelho). Dá para tirar a foto pelo celular. Antes de salvar você revisa tudo, e lançamentos repetidos já vêm desmarcados |
| **Lançamentos** | Busca e filtros (mês, categoria, banco/cartão). Ao trocar a categoria, o app corrige os lançamentos parecidos e aplica a regra nas próximas importações. Também tem lançamento manual, backup em JSON, exportação para CSV e restauração |
| **Orçamento** | Métodos **50/30/20**, **70/20/10**, **Envelopes**, **Base zero** e **Pague-se primeiro**. Gráfico ideal x real e realocações calculadas |
| **Objetivos** | Metas com prazo e prioridade: quanto guardar por mês, progresso e registro de aportes. Sugere a reserva de emergência (6× os gastos essenciais) |
| **Organizador IA** | Diagnóstico, realocações, objetivos sugeridos, alertas e próximos passos. Aceita perguntas. Sem IA, usa um plano automático feito com as regras do app |

## Assistente (conversa com a IA)

O botão **Assistente** (canto inferior direito, em qualquer tela) abre uma conversa. Ele entende pedidos como:

- *"Quanto gastei com iFood em novembro?"* → procura nos lançamentos e responde com os números;
- *"Crie uma reserva de emergência de R$ 12 mil até dez/27"*, *"Registre um aporte de R$ 300 na viagem"*;
- *"Mude a Netflix para Assinaturas"*, *"Apague os lançamentos repetidos do Uber de ontem"*, *"Anote R$ 45 de feira hoje"*;
- *"Use o método 50/30/20"*, *"Limite delivery a R$ 300 por mês"*;
- *"Abra a tela de orçamento"*.

**Toda mudança aparece num cartão com Confirmar e Recusar.** Nada é alterado sem o seu toque. A conversa fica salva só neste aparelho (botão **Nova** apaga).

Como funciona: o Gemini recebe a lista de ferramentas do app (`src/lib/assistantTools.ts`). As consultas rodam no próprio aparelho (`src/lib/assistant.ts`), e o resultado volta para a IA. As alterações são validadas e só aplicadas depois da confirmação.

## App instalável, tema escuro e celular

- **Instalar:** no Android e no computador (Chrome/Edge) aparece o botão **Instalar app** no topo. No iPhone, o mesmo botão explica o caminho: Safari → Compartilhar → *Adicionar à Tela de Início*. Instalado, o app abre em tela cheia, tem atalhos (Importar, Organizador, Objetivos) e funciona **sem internet** depois da primeira visita. Só a leitura de PDF/foto e o Organizador IA precisam de conexão.
- **Compartilhar → Organiza** (Android, com o app instalado): no app do banco ou no Gmail, compartilhe o PDF ou a foto da fatura e escolha *Organiza*. A tela Importar abre com o arquivo.
- **Atualizações:** quando sai uma versão nova, aparece o aviso *Nova versão disponível → Atualizar agora*. Ao publicar, aumente `VERSION` em `public/sw.js`.
- **Tema:** o botão no topo alterna entre **Automático** (segue o celular/computador), **Claro** e **Escuro**. A escolha fica salva. Os gráficos têm cores próprias para cada tema, validadas para daltonismo.
- **Responsivo:** barra de navegação inferior no celular e no tablet, menu no topo a partir de 1024 px. Listas e gráficos se reorganizam sem rolagem lateral (testado de 320 px a 1440 px).

## Open Finance (conectar o banco)

A conexão usa a [Pluggy](https://pluggy.ai), agregadora autorizada no Open Finance Brasil.

1. Em **Importar → Conectar banco**, a pessoa escolhe o banco no widget da Pluggy e autoriza no app do banco. O Organiza não vê nem guarda senha.
2. Ao voltar, o app sincroniza os últimos 90 dias. Os lançamentos passam pela mesma revisão dos arquivos: categorias pelas regras aprendidas, parcelas do cartão, duplicados com PDF/CSV já desmarcados. O que já veio do banco não entra de novo.
3. **Sincronizar** busca o que é novo (volta 10 dias a partir da última vez, porque bancos lançam com atraso). **Reautorizar** aparece quando o consentimento vence. **Desconectar** apaga a conexão na Pluggy e encerra o acesso.

**Para ativar** (quem publica o app):

1. Crie uma conta em `dashboard.pluggy.ai` e uma *Application*. Copie o *Client ID* e o *Client Secret*.
2. Na Vercel, cadastre `PLUGGY_CLIENT_ID` e `PLUGGY_CLIENT_SECRET`. Para testar com o banco fictício *Pluggy Bank*, cadastre também `PLUGGY_INCLUDE_SANDBOX=true`.
3. Se a Pluggy pedir, libere o domínio do app nas configurações da Application (o widget recusa sites não autorizados).
4. Publique de novo. `/api/health` passa a mostrar `"openFinance": true`.

Bancos reais em produção dependem do plano contratado com a Pluggy.

**Segurança:** a chave da Pluggy fica só no servidor. Cada aparelho tem um identificador aleatório, gravado na conexão quando ela é criada e conferido em toda leitura. Sem ele, o id da conexão sozinho não abre nada. Esse identificador **não** vai no backup: em outro aparelho, conecte o banco de novo. O acesso é só de leitura e o servidor não guarda os lançamentos. *Apagar tudo* limpa o aparelho, mas não desconecta o banco: use **Desconectar** antes.

## Vários bancos sem perder dados

- Importe o extrato de cada conta e a fatura de cada cartão, do mesmo período. Dê um nome a cada conta em *Opções* (ex.: "Itaú conta", "Nubank cartão").
- Pagamento de fatura e transferências entre contas suas não contam como gasto nem receita.
- **Backup:** um aviso no topo lembra quando há dados novos sem backup (logo no primeiro uso e depois a cada 7 dias). No celular, *Fazer backup agora* abre o Compartilhar para salvar no Drive ou mandar por e-mail. *Lembrar depois* adia 3 dias.
- **Proteção contra limpeza:** o app pede ao navegador armazenamento persistente, para ele não apagar os dados sozinho quando faltar espaço. O estado aparece em *Lançamentos → Seus dados*. Limpar os dados do navegador manualmente ainda apaga tudo, por isso o backup continua essencial.

## Privacidade

- Lançamentos, objetivos e regras ficam **só no navegador** (localStorage). O servidor não guarda nada.
- No Open Finance, o servidor só repassa os lançamentos do banco para o aparelho. Nada fica salvo nele.
- O service worker **nunca** guarda respostas da API: o cache offline tem só as telas do app.
- O PDF ou a foto vai para o Gemini **apenas para leitura** e não fica salvo em lugar nenhum.
- O Organizador IA (plano completo) recebe **somente totais por categoria**, as metas e os nomes dos estabelecimentos onde você mais gasta.
- O **Assistente** recebe um resumo curto e, quando precisa responder, os lançamentos que ele consultar (data, descrição, valor, categoria, conta; no máximo 40 por consulta). Nunca recebe senhas, e o servidor não guarda a conversa.

## Rodar localmente

```bash
cd organiza-ai
npm install
cp .env.example .env   # coloque sua GEMINI_API_KEY (aistudio.google.com/apikey)
npm run dev            # http://localhost:3000
npm test               # testes da lógica financeira
```

Sem a chave, o app continua funcionando com CSV/OFX, dados de exemplo e plano automático. Só a leitura de PDF e de foto fica indisponível.

## Publicar na Vercel

Importe o repositório, defina **Root Directory = `organiza-ai`** e crie a variável `GEMINI_API_KEY` (e, para o Open Finance, `PLUGGY_CLIENT_ID` e `PLUGGY_CLIENT_SECRET`). O `vercel.json` já configura o build, a função `/api` (até 60 s) e os cabeçalhos de segurança.

## Arquitetura

```
src/lib/
  categories.ts   # categorias e grupo de cada uma (essencial, estilo, futuro…)
  categorize.ts   # palavras-chave e regras aprendidas com o usuário
  transactions.ts # validação do que vem da IA/arquivos e detecção de duplicados
  fileParsers.ts  # CSV e OFX (números e datas no formato brasileiro)
  summary.ts      # médias, séries mensais e maiores estabelecimentos
  methods.ts      # os 5 métodos e o cálculo das realocações
  goals.ts        # objetivos e reserva de emergência
  advisor.ts      # alertas, plano automático e o resumo enviado à IA
  openfinance.ts  # conversão Pluggy → app (sinal, categoria, parcela, nome da conta)
  openfinanceClient.ts # widget, sincronização e remoção do que já foi importado
  sample.ts       # dados de exemplo
  backup.ts       # backup (compartilhar/baixar), lembrete e armazenamento persistente
  assistantTools.ts # ferramentas e instruções do assistente (usado também pelo servidor)
  assistant.ts    # executa consultas e prepara alterações (com validação)
  chatEngine.ts   # conversa: histórico, chamadas ao /api/chat e confirmações
src/components/   # uma tela por arquivo; gráficos em Charts.tsx
src/store.tsx     # estado e gravação no aparelho
server/api.ts     # /api/extract (leitura do arquivo) e /api/advisor (plano)
server/openfinance.ts # /api/openfinance/* (token, sync, status, disconnect)
server/chat.ts    # /api/chat: limpeza e limites da conversa enviada ao Gemini
api/index.ts      # a mesma API como função da Vercel
```

| Quero mudar… | Arquivo |
|---|---|
| Categorias ou o grupo de uma categoria | `src/lib/categories.ts` |
| Palavras que categorizam automaticamente | `src/lib/categorize.ts` |
| Percentuais dos métodos ou o limite de corte por categoria | `src/lib/methods.ts` |
| Como categorias da Pluggy viram categorias do app | `src/lib/openfinance.ts` → `CATEGORY_MAP` |
| O que o assistente pode fazer, ou as instruções dele | `src/lib/assistantTools.ts` (e `planChange` em `src/lib/assistant.ts`) |
| Instruções da IA para ler extratos | `server/api.ts` → `extractPrompt` |
| Cores (claro e escuro) | `src/index.css` e `src/lib/chartTheme.ts`. A paleta segue a skill UI UX Pro Max, perfil *Personal Finance Tracker* (azul de confiança + verde de lucro), com ajustes de contraste anotados no CSS |
| Instalação, offline e atualização | `public/manifest.webmanifest`, `public/sw.js` e `src/lib/pwa.ts` |
