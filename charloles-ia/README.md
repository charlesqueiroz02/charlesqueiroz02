# Charloles IA

Inteligência artificial **própria**, escrita do zero em Python/PyTorch: sem API da OpenAI, Google ou Anthropic e sem custo por mensagem. Ela roda no seu computador ou servidor e **continua aprendendo** com quem conversa com ela.

## O que tem dentro

| Peça | Arquivo | O que faz |
|---|---|---|
| Tokenizador | `charloles/tokenizador.py` | BPE em nível de bytes (o mesmo método do GPT), treinado nos seus textos. Entende acentos, emojis e código. |
| Cérebro | `charloles/modelo.py` | Transformer da mesma família do Llama/Qwen: RMSNorm, RoPE, SwiGLU, atenção com GQA e FlashAttention, cache KV para gerar rápido. |
| Treino | `charloles/treino.py` | AdamW, aquecimento + cosseno, corte de gradiente, precisão mista em GPU, checkpoints atômicos. |
| Memória | `charloles/memoria.py` | SQLite + busca BM25 (RAG): o que ela aprende numa conversa já vale na próxima resposta. |
| Ferramentas | `charloles/ferramentas.py` | Calculadora segura, data e hora, "lembre que…". Fácil de acrescentar novas. |
| Aprendizado contínuo | `charloles/cerebro.py` | O ciclo regenerativo (abaixo). |
| API + interface | `charloles/servidor.py`, `charloles/web/` | FastAPI com respostas em tempo real e tela de chat com 👍 👎 e Corrigir. |

## O ciclo regenerativo

1. **Acordada.** Ela conversa e registra tudo. Você aprova (👍), reprova (👎), corrige uma resposta ou ensina um fato ("lembre que…"). Os fatos ensinados vão para a memória e passam a valer **na hora**.
2. **Dormindo** (`dormir`). O que foi aprovado, corrigido e ensinado é gravado nos **pesos** do modelo. Durante esse treino ela também revisita o que já sabia (*replay*), para não esquecer.
3. **Regeneração com segurança.** A versão nova só substitui a atual se **melhorar no conteúdo novo sem piorar no antigo**. Se piorar, é descartada. Toda versão aceita fica guardada e pode ser restaurada (`reverter`).

Há também uma **checagem anti-invenção**: quando existe uma memória que responde à pergunta e o modelo responde com palavras que não estão nela, a Charloles responde com a própria memória ("Pelo que aprendi: …").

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
pytest testes/                      # testes automáticos (≈10 s)
```

Para proteger a API, defina uma chave: `CHARLOLES_CHAVE=minha-chave python cli.py servir`. Os apps passam o cabeçalho `Authorization: Bearer minha-chave`; no navegador, abra `http://127.0.0.1:8000/?chave=minha-chave`.

### No celular

O celular só mostra a tela: quem pensa é o computador onde a Charloles está ligada.

**Em casa ou no escritório (mesmo Wi-Fi):**

1. No computador, ligue com uma chave e a opção `--celular`:
   - Windows: `set CHARLOLES_CHAVE=minhasenha` e depois `python cli.py servir --celular`
   - Mac/Linux: `CHARLOLES_CHAVE=minhasenha python cli.py servir --celular`
2. O terminal mostra o endereço, por exemplo `http://192.168.0.15:8000/?chave=minhasenha`. Digite-o no navegador do celular.
3. Instale como app: no iPhone (Safari), toque em **Compartilhar → Adicionar à Tela de Início**; no Android (Chrome), toque em **⋮ → Adicionar à tela inicial** (ou **Instalar app**).
4. No celular, o botão **☰ Painel** abre Ensinar, Dormir e a lista de memórias.

Se o celular não abrir: confira se os dois estão no mesmo Wi-Fi e, no Windows, permita o Python quando o Firewall perguntar (rede privada).

**Fora de casa (4G ou outra rede):** o computador precisa estar acessível pela internet. Há dois caminhos:
- **Túnel** (grátis, sem mexer no roteador): instale o Cloudflare Tunnel (`cloudflared`) e rode `cloudflared tunnel --url http://localhost:8000`. Ele dá um endereço `https://….trycloudflare.com` para abrir no celular. O computador precisa ficar ligado. Use sempre a chave.
- **Servidor na nuvem:** alugue uma VPS (servidor virtual), copie a pasta e rode `python cli.py servir --celular` lá. Assim ela fica no ar 24 horas sem depender do seu computador.

### Usar nos seus apps (Valorize, Dicta…)

```bash
curl -X POST http://127.0.0.1:8000/api/conversar \
  -H "Content-Type: application/json" -H "Authorization: Bearer minha-chave" \
  -d '{"mensagem": "Qual é a fórmula de Graham?", "sessao": "usuario-42"}'
# → {"id": 7, "resposta": "...", "fonte": "modelo", "memorias": [...]}

curl -X POST http://127.0.0.1:8000/api/avaliar -H "Content-Type: application/json" \
  -d '{"id": 7, "nota": 1}'                       # ou nota -1, ou "correcao": "texto certo"
```

Outras rotas: `/api/conversar/stream` (texto chegando aos poucos), `/api/ensinar`, `/api/memorias`, `/api/dormir`, `/api/reverter`, `/api/estado`, `/api/versoes`.

## Expectativa honesta: o que decide a qualidade

O **código** já é da mesma família dos grandes modelos. O que separa a Charloles de um ChatGPT é **tamanho do modelo e quantidade de dados**, não a arquitetura:

| Etapa | Dados | Modelo (`--preset`) | Máquina | Resultado esperado |
|---|---|---|---|---|
| Hoje (dados de exemplo) | ~8 KB de texto, 53 conversas | `mini` (1,9 M parâmetros) | CPU, 5 min | Responde bem o que estudou, ferramentas e memória funcionam; fora disso, divaga |
| Próximo passo | 100 MB–1 GB de texto em português + 2.000+ conversas | `pequeno` (~16 M) | 1 GPU, horas | Escreve português fluente sobre os assuntos dos dados |
| Produto | 10 GB+ de texto + 20.000+ conversas | `medio` (~88 M) | 1–4 GPUs, dias | Assistente útil num domínio (ex.: finanças, seu negócio) |

Com os dados de exemplo, o teste mostrou: ela responde certo "Quem é você?", "Qual é a moeda do Brasil?", "O que é fotossíntese?", faz contas, usa a memória e aprende correções ao dormir (o erro no conteúdo novo caiu de 5,2 para 0,02 e o conhecimento antigo também melhorou, de 1,65 para 1,50). Para perguntas que nunca viu, ela ainda inventa texto: isso só melhora com mais dados.

**Como crescer:**

1. **Mais texto em português** em `dados/textos/` (`.txt` ou `.md`): textos que você tem direito de usar, documentos da empresa, a Wikipédia em português (dumps.wikimedia.org), o Corpus Carolina (USP).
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
  cerebro/                  (criado pelo treino; fica fora do git) pesos, versões, memória
```
