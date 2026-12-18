# Charloles IA

Inteligência artificial **própria**, escrita do zero em Python/PyTorch: sem API da OpenAI, Google ou Anthropic e sem custo por mensagem. Ela roda no seu computador ou servidor e **continua aprendendo** com quem conversa com ela.

## O que tem dentro

| Peça | Arquivo | O que faz |
|---|---|---|
| Tokenizador | `charloles/tokenizador.py` | BPE em nível de bytes (o mesmo método do GPT), treinado nos seus textos. Entende acentos, emojis e código. |
| Cérebro | `charloles/modelo.py` | Transformer da mesma família do Llama/Qwen: RMSNorm, RoPE, SwiGLU, atenção com GQA e FlashAttention, cache KV para gerar rápido. |
| Treino | `charloles/treino.py` | AdamW, aquecimento + cosseno, corte de gradiente, precisão mista em GPU, checkpoints atômicos. |
| Memória | `charloles/memoria.py` | SQLite + busca BM25 (RAG): o que ela aprende numa conversa já vale na próxima resposta. |
| Biblioteca | `charloles/biblioteca.py` | Livros e documentos (PDF, Word, TXT) para consulta, com busca de texto completo e citação da página. |
| Ferramentas | `charloles/ferramentas.py` | Contas exatas: calculadora segura, Graham, Bazin, juros compostos, data e hora, "lembre que…". Fácil de acrescentar novas. |
| Aprendizado contínuo | `charloles/cerebro.py` | O ciclo regenerativo (abaixo). |
| API + interface | `charloles/servidor.py`, `charloles/web/` | FastAPI com respostas em tempo real e tela de chat com 👍 👎 e Corrigir. |

## O ciclo regenerativo

1. **Acordada.** Ela conversa e registra tudo. Você aprova (👍), reprova (👎), corrige uma resposta ou ensina um fato ("lembre que…"). Os fatos ensinados vão para a memória e passam a valer **na hora**.
2. **Dormindo** (`dormir`). O que foi aprovado, corrigido e ensinado é gravado nos **pesos** do modelo. Durante esse treino ela também revisita o que já sabia (*replay*), para não esquecer.
3. **Regeneração com segurança.** A versão nova só substitui a atual se **melhorar no conteúdo novo sem piorar no antigo**. Se piorar, é descartada. Toda versão aceita fica guardada e pode ser restaurada (`reverter`).

Há também uma **checagem anti-invenção**: quando existe uma memória ou um trecho de livro que responde à pergunta e o modelo responde com palavras que não estão nele, a Charloles responde com a própria fonte ("Pelo que aprendi: …" ou "Segundo «Livro», p. 12: …").

## Como usar

```bash
cd charloles-ia
pip install -r requirements.txt

python cli.py criar                 # treina um cérebro novo com os dados de dados/ (≈5 min em CPU)
python cli.py conversar             # conversa no terminal (/bom, /ruim, /corrigir, /ensinar, /dormir)
python cli.py servir                # abre http://127.0.0.1:8000 com a tela de chat
python cli.py ensinar "O escritório fica na Avenida Beira Mar."
python cli.py dormir                # consolida o aprendizado nos pesos
python cli.py estado                # versões, memórias, conversas
python cli.py reverter v0000        # volta para uma versão anterior
pytest testes/                      # testes automáticos (≈15 s)
```

## Ferramentas financeiras (cálculo exato)

Quando a pergunta é uma conta, a Charloles não "adivinha": ela reconhece o pedido, aplica a fórmula e responde com precisão de máquina, mostrando a conta. Funciona no chat, no celular e na API, sem precisar treinar nada.

| Pergunte assim | Ela responde |
|---|---|
| "Preço justo de Graham com LPA 5 e VPA 30" | √(22,5 × 5 × 30) = **R$ 58,09** |
| "Graham LPA 4,50 VPA 22,30 cotação 28" | R$ 47,52, ação 41,07% abaixo (margem de segurança) |
| "Preço teto de Bazin com dividendos de R$ 2,40" | R$ 2,40 ÷ 6% = **R$ 40,00** |
| "Bazin proventos 3,20 yield de 8% cotação 35,90" | R$ 40,00, ação 10,25% abaixo do teto |
| "Quanto rendem R$ 1.000 a 1% ao mês por 5 anos, aportando R$ 200 por mês?" | Montante **R$ 18.150,63**, investido R$ 13.000,00, juros R$ 5.150,63 |
| "Juros compostos de 10 mil a 12% ao ano por 3 anos" | Converte para a taxa mensal equivalente: **R$ 14.049,28** |

- **Graham:** √(22,5 × LPA × VPA). Com LPA ou VPA negativos ela avisa que a fórmula não se aplica.
- **Bazin:** dividendos anuais por ação ÷ yield mínimo (6% se você não disser outro).
- **Juros compostos:** M = C × (1 + i)ⁿ + A × ((1 + i)ⁿ − 1) ÷ i, com aportes no fim de cada mês. Aceita "ao mês", "a.m.", "ao ano", "a.a.", prazos em meses e anos, valores como "1.000,50", "10 mil", "1 milhão".
- Se faltar um dado, ela pede o que falta em vez de inventar. Perguntas de conversa ("quem foi Graham?") continuam com o cérebro.
- Para usar em outro programa Python: `from charloles.ferramentas import graham, bazin, juros_compostos`.

## Livros, leitura e memória

A Charloles tem três jeitos de guardar o que aprende, e cada um serve para uma coisa:

| | Biblioteca | Ler (`ler`) | Contexto |
|---|---|---|---|
| O que é | Estante de consulta | Estudar o livro | Memória de curto prazo |
| Para quê | Saber **o conteúdo** com precisão | Escrever melhor e no estilo dos livros | Lembrar mais da conversa atual |
| Treina? | Não: vale na hora | Sim (minutos a horas) | Sim, uma vez |
| Inventa? | Não: cita título e página | Pode misturar fatos | — |

**Na prática:** coloque manuais, políticas e livros na **biblioteca**. Use o **ler** quando tiver bastante texto (centenas de páginas ou mais) para ela escrever melhor.

### Biblioteca (consulta, sem treino)

```bash
python cli.py biblioteca adicionar manual.pdf politicas.docx livros/   # arquivos ou pastas
python cli.py biblioteca listar
python cli.py biblioteca buscar "quanto custa o plano premium"         # testa a busca
python cli.py biblioteca remover 3
```

No Painel do administrador: **Biblioteca → + Adicionar livro ou documento** (até 50 MB por arquivo, também pelo celular).

- Ela divide cada documento em trechos de ~150 palavras, sem atravessar a virada de página, e acha as frases que respondem à pergunta mesmo com outras palavras ("cancelar" encontra "cancelamento").
- A resposta mostra a fonte: 📖 «Manual do Cliente», p. 3.
- PDF escaneado (foto da página) não tem texto: ele precisa passar por OCR antes.

### Ler (continuar o pré-treino)

```bash
python cli.py ler livros/                  # .txt, .md, .pdf, .docx
python cli.py ler livros/ --biblioteca     # estuda e também guarda na biblioteca
```

Ela estuda o texto novo e, ao mesmo tempo, revisa o que já sabia, para não esquecer como conversar. Vale a mesma regra do "dormir": a versão nova só é aceita se aprender o texto novo sem piorar o antigo (tolerância de 10%, ajustável com `--tolerancia`). Se aceita, o texto passa a fazer parte da revisão das próximas vezes. O número de passos é calculado pelo tamanho do texto (ou use `--passos`).

No teste, ao ler um texto de 1.600 palavras que nunca tinha visto, o erro dela nesse texto caiu de 8,9 para 5,0 em 20 segundos, e o conhecimento antigo melhorou (1,61 → 1,47).

O vocabulário (tokenizador) é o que foi criado no `criar`: palavras novas funcionam, mas ocupam mais tokens. Se o assunto mudar muito, vale recriar o cérebro com todos os textos juntos.

### Contexto (memória de curto prazo)

```bash
python cli.py criar --contexto 1024       # já nasce com 1.024 tokens
python cli.py ampliar-contexto 1024       # amplia um cérebro que já existe
```

Com mais contexto ela lembra de mais turnos da conversa e cabem mais trechos da biblioteca em cada resposta. O custo: cada resposta fica mais lenta e o treino usa mais memória. Para ampliar, ela pratica com textos longos e conversas longas, e a mudança só é aceita se melhorar. Com pouco texto (menos de 100 tokens por posição do contexto, ex.: 51 mil para 512), ela avisa: a ampliação tende a ser rejeitada ou a melhorar pouco. Use o `ler` antes.

No teste, ampliar de 256 para 512 tokens foi aceito, e uma conversa de 7 perguntas coube inteira no contexto.

## Segurança e proteções

### Administrador e usuários

Ligue com **duas chaves**: uma sua (administrador) e outra para quem só vai usar.

- Windows: `set CHARLOLES_CHAVE_ADMIN=senha-do-charles` e `set CHARLOLES_CHAVE=senha-dos-usuarios`, depois `python cli.py servir`
- Mac/Linux: `CHARLOLES_CHAVE_ADMIN=senha-do-charles CHARLOLES_CHAVE=senha-dos-usuarios python cli.py servir`

| Pode fazer | Administrador | Usuário |
|---|:-:|:-:|
| Conversar, 👍 👎, corrigir, sugerir fatos | ✅ | ✅ (vai para aprovação) |
| Baixar ou apagar os próprios dados | ✅ | ✅ |
| Aprovar ou rejeitar o que os usuários ensinaram | ✅ | ❌ |
| Dormir, reverter versões, apagar memórias, editar o filtro | ✅ | ❌ |

No navegador, abra `http://127.0.0.1:8000/?chave=SUA-CHAVE` uma vez: a chave fica guardada no aparelho. Os apps enviam o cabeçalho `Authorization: Bearer SUA-CHAVE`.
Sem nenhuma chave, o acesso é livre e total (bom só para usar sozinho no seu computador). Só com `CHARLOLES_CHAVE`, quem tem a chave é administrador.

### Aprovação antes de aprender

Fatos, 👍 e correções de **usuários** entram na fila **Aguardando aprovação** (no Painel do administrador ou com `python cli.py fila`). Só o que você aprovar passa a ser usado nas respostas e vai para os pesos no próximo "dormir". O que você ensina como administrador vale na hora.

```bash
python cli.py fila                  # lista o que está esperando
python cli.py aprovar fato 3        # tipos: fato, correcao, aprovacao
python cli.py rejeitar correcao 7
```

### Filtro de conteúdo

As regras ficam em `cerebro/filtro.txt` (e no Painel do administrador, em **Filtro de conteúdo**). Uma por linha, com resposta personalizada opcional:

```
fabricar bomba
nome do concorrente | Prefiro não comentar sobre outras empresas.
```

O filtro age na **pergunta**, na **resposta** (que é interrompida e trocada se bater numa regra) e no que as pessoas tentam **ensinar**. Ignora maiúsculas e acentos e só casa palavras inteiras. A lista inicial já vem com temas de violência, golpes e ofensas e, para quem fala em suicídio, responde indicando o **CVV (188)**. Revise e complete a lista para o seu público.

### Dados pessoais (LGPD)

- Cada aparelho recebe um identificador aleatório. No Painel, **Meus dados → Baixar** entrega tudo o que está guardado daquela pessoa e **Apagar tudo** apaga as conversas e os fatos dela.
- Pelo terminal: `python cli.py exportar-dados <sessao>` e `python cli.py apagar-dados <sessao>`.
- O que **já foi consolidado nos pesos** não sai só apagando o banco. A resposta avisa quantos itens estavam nessa situação. Para removê-los também do modelo, reverta para uma versão anterior (`python cli.py reverter vNNNN`).
- Nos seus apps, use em `sessao` um identificador **aleatório e secreto** por pessoa (não o CPF nem o e-mail): quem conhece a sessão consegue ler e apagar os dados dela.
- Você continua responsável por avisar os usuários de que as conversas são guardadas e para quê (política de privacidade).

### No celular

O celular só mostra a tela: quem pensa é o computador onde a Charloles está ligada.

**Em casa ou no escritório (mesmo Wi-Fi):**

1. No computador, ligue com as chaves (veja "Administrador e usuários") e a opção `--celular`:
   - Windows: `set CHARLOLES_CHAVE_ADMIN=senha-do-charles`, `set CHARLOLES_CHAVE=senha-dos-usuarios` e depois `python cli.py servir --celular`
   - Mac/Linux: `CHARLOLES_CHAVE_ADMIN=senha-do-charles CHARLOLES_CHAVE=senha-dos-usuarios python cli.py servir --celular`
2. O terminal mostra os endereços do administrador e dos usuários, por exemplo `http://192.168.0.15:8000/?chave=senha-do-charles`. Digite o seu no navegador do celular e mande o dos usuários para quem vai usar.
3. Instale como app: no iPhone (Safari), toque em **Compartilhar → Adicionar à Tela de Início**; no Android (Chrome), toque em **⋮ → Adicionar à tela inicial** (ou **Instalar app**).
4. No celular, o botão **☰ Painel** abre Ensinar, a fila de aprovação, Dormir, o filtro e Meus dados.

Se o celular não abrir: confira se os dois estão no mesmo Wi-Fi e, no Windows, permita o Python quando o Firewall perguntar (rede privada).

**Fora de casa (4G ou outra rede):** o computador precisa estar acessível pela internet. Há dois caminhos:
- **Túnel** (grátis, sem mexer no roteador): instale o Cloudflare Tunnel (`cloudflared`) e rode `cloudflared tunnel --url http://localhost:8000`. Ele dá um endereço `https://….trycloudflare.com` para abrir no celular. O computador precisa ficar ligado. Use sempre a chave.
- **Servidor na nuvem:** alugue uma VPS (servidor virtual), copie a pasta e rode `python cli.py servir --celular` lá. Assim ela fica no ar 24 horas sem depender do seu computador.

### Usar nos seus apps (Valorize, Dicta…)

```bash
curl -X POST http://127.0.0.1:8000/api/conversar \
  -H "Content-Type: application/json" -H "Authorization: Bearer minha-chave" \
  -d '{"mensagem": "Qual é a fórmula de Graham?", "sessao": "a8f3c2e9d1b74f06"}'
# → {"id": 7, "resposta": "...", "fonte": "modelo", "memorias": [...]}

curl -X POST http://127.0.0.1:8000/api/avaliar -H "Content-Type: application/json" \
  -H "Authorization: Bearer minha-chave" \
  -d '{"id": 7, "nota": 1, "sessao": "a8f3c2e9d1b74f06"}'   # ou nota -1, ou "correcao": "texto certo"
```

A lista completa de rotas, e quais são só do administrador, está no topo de `charloles/servidor.py`.

## Expectativa honesta: o que decide a qualidade

O **código** já é da mesma família dos grandes modelos. O que separa a Charloles de um ChatGPT é **tamanho do modelo e quantidade de dados**, não a arquitetura:

| Etapa | Dados | Modelo (`--preset`) | Máquina | Resultado esperado |
|---|---|---|---|---|
| Hoje (dados de exemplo) | ~8 KB de texto, 53 conversas | `mini` (1,9 M parâmetros) | CPU, 5 min | Responde bem o que estudou, ferramentas e memória funcionam; fora disso, divaga |
| Próximo passo | 100 MB–1 GB de texto em português + 2.000+ conversas | `pequeno` (~16 M) | 1 GPU, horas | Escreve português fluente sobre os assuntos dos dados |
| Produto | 10 GB+ de texto + 20.000+ conversas | `medio` (~88 M) | 1–4 GPUs, dias | Assistente útil num domínio (ex.: finanças, seu negócio) |

Com os dados de exemplo, o teste mostrou: ela responde certo "Quem é você?", "Qual é a moeda do Brasil?", "O que é fotossíntese?", faz contas, usa a memória e aprende correções ao dormir (o erro no conteúdo novo caiu de 5,2 para 0,02 e o conhecimento antigo também melhorou, de 1,65 para 1,50). Para perguntas que nunca viu, ela ainda inventa texto: isso só melhora com mais dados.

**Como crescer:**

1. **Mais texto em português** em `dados/textos/` (`.txt`, `.md`, `.pdf` ou `.docx`) para um cérebro novo, ou com `python cli.py ler` num cérebro existente: textos que você tem direito de usar, documentos da empresa, a Wikipédia em português (dumps.wikimedia.org), o Corpus Carolina (USP).
2. **Mais conversas** em `dados/conversas.jsonl`, uma por linha, no formato:
   `{"mensagens": [{"papel": "usuario", "texto": "..."}, {"papel": "charloles", "texto": "..."}]}`.
   As conversas que os usuários aprovam e corrigem pelo app viram dados novos sozinhas.
3. **Preset maior e mais passos:** `python cli.py criar --preset pequeno --vocab 16000 --passos 20000 --passos-chat 3000 --lote 32` numa máquina com GPU (detectada sozinha).

**Atalho para chegar mais rápido à qualidade** (fica para uma próxima etapa): começar de um modelo aberto (Qwen, Llama, Mistral), que roda no seu servidor, sem custo por mensagem e sem depender de API, e plugar nele a mesma memória, as mesmas ferramentas e o mesmo ciclo regenerativo (com ajuste fino LoRA no lugar do treino completo). Você continua dono de tudo.

## Estrutura

```
charloles-ia/
  cli.py                    linha de comando
  charloles/                código da IA
  dados/textos/             textos para o pré-treino
  dados/conversas.jsonl     conversas de exemplo
  testes/                   testes automáticos
  cerebro/                  (criado pelo treino; fica fora do git) pesos, versões, memória, biblioteca
```
