"""Charloles: junta modelo, tokenizador, memória, ferramentas e aprendizado contínuo.

Ciclo regenerativo
------------------
1. Acordada (conversando): cada resposta é registrada; o usuário pode aprovar (👍),
   reprovar (👎) ou corrigir. Fatos ensinados entram na memória e já são usados
   na próxima resposta (RAG) — aprendizado imediato, sem treino.
2. Dormindo (`dormir()`): o que foi aprovado/corrigido/ensinado é consolidado nos
   pesos do modelo com ajuste fino, misturado com *replay* do conhecimento antigo
   para não esquecer o que já sabia.
3. Regeneração com segurança: a nova versão só substitui a atual se não piorar no
   conhecimento antigo e melhorar no novo. Caso contrário é descartada. Toda versão
   aceita fica guardada e pode ser restaurada (`reverter`).

A mesma regra de segurança vale para `ler()` (continuar o pré-treino com livros novos)
e `ampliar_contexto()` (aumentar a memória de curto prazo). Livros inteiros para
consulta ficam na `biblioteca`, sem treino.
"""
from __future__ import annotations

import copy
import dataclasses
import json
import random
import shutil
import time
from pathlib import Path
from typing import Iterator

import numpy as np
import torch

from .biblioteca import Biblioteca, Trecho
from .config import Config, ConfigModelo
from .dados import (
    ConjuntoConversas, CorpusTokens, PROMPT_SISTEMA, exemplos_com_memoria, formatar_conversa,
    ler_conversas, tokenizar_corpus,
)
from .ferramentas import extrair_ensino, usar_ferramentas
from .filtro import RESPOSTA_PADRAO, Filtro
from .memoria import Memoria, raizes
from .modelo import CharlolesGPT
from .tokenizador import Tokenizador
from .treino import avaliar, carregar_checkpoint, dispositivo_padrao, salvar_checkpoint, treinar


class Charloles:
    ARQ_MODELO = "atual.pt"
    ARQ_TOKENIZADOR = "tokenizador.json"
    ARQ_CORPUS = "corpus.bin"
    ARQ_CONVERSAS = "conversas_base.jsonl"
    ARQ_MEMORIA = "memoria.db"
    ARQ_FILTRO = "filtro.txt"
    ARQ_BIBLIOTECA = "biblioteca.db"

    def __init__(self, pasta: str | Path = "cerebro", dispositivo: str | None = None) -> None:
        self.pasta = Path(pasta)
        if not (self.pasta / self.ARQ_MODELO).exists():
            raise FileNotFoundError(
                f"Nenhum cérebro em '{self.pasta}'. Crie um com: python cli.py criar"
            )
        self.dispositivo = dispositivo or dispositivo_padrao()
        self.tok = Tokenizador.carregar(self.pasta / self.ARQ_TOKENIZADOR)
        self.modelo, self.cfg, extra = carregar_checkpoint(self.pasta / self.ARQ_MODELO, self.dispositivo)
        self.versao = extra.get("versao", 0)
        self.memoria = Memoria(self.pasta / self.ARQ_MEMORIA)
        self.filtro = Filtro(self.pasta / self.ARQ_FILTRO)
        self.biblioteca = Biblioteca(self.pasta / self.ARQ_BIBLIOTECA)
        self.sessoes: dict[str, list[dict]] = {}
        self._parar = {self.tok.id("<|fim_turno|>"), self.tok.id("<|fim|>"),
                       self.tok.id("<|usuario|>"), self.tok.id("<|inicio|>")}

    # =================================================================== criação
    @classmethod
    def criar(
        cls,
        pasta: str | Path,
        textos: list[str],
        conversas: list[list[dict]],
        preset: str = "mini",
        tamanho_vocab: int = 4096,
        passos_pretreino: int = 1500,
        passos_chat: int = 500,
        lote: int = 16,
        dispositivo: str | None = None,
        contexto: int | None = None,
        log=print,
    ) -> "Charloles":
        """Nasce um cérebro novo: tokenizador → pré-treino → ajuste de chat."""
        pasta = Path(pasta)
        pasta.mkdir(parents=True, exist_ok=True)
        dispositivo = dispositivo or dispositivo_padrao()

        log("1/4 Treinando o tokenizador…")
        com_memoria = exemplos_com_memoria()
        textos_conv = [m["texto"] for c in conversas for m in c] + [PROMPT_SISTEMA]
        textos_conv += [m["texto"] for c, _ in com_memoria[:50] for m in c]
        tok = Tokenizador()
        tok.treinar(textos + textos_conv, tamanho_vocab, verbose=True)
        tok.salvar(pasta / cls.ARQ_TOKENIZADOR)
        log(f"   vocabulário: {tok.tamanho} tokens")

        log("2/4 Tokenizando o corpus…")
        n = tokenizar_corpus(tok, textos + ["\n".join(textos_conv)], pasta / cls.ARQ_CORPUS)
        log(f"   {n:,} tokens".replace(",", "."))
        with open(pasta / cls.ARQ_CONVERSAS, "w", encoding="utf-8") as f:
            for c in conversas:
                f.write(json.dumps({"mensagens": c}, ensure_ascii=False) + "\n")

        cfg = Config(modelo=ConfigModelo.preset(preset, tamanho_vocab=tok.tamanho))
        if contexto:
            cfg.modelo.contexto = contexto
        cfg.treino.lote = lote
        modelo = CharlolesGPT(cfg.modelo)
        log(f"3/4 Pré-treino: {modelo.num_parametros() / 1e6:.2f}M parâmetros, "
            f"contexto de {cfg.modelo.contexto} tokens, em {dispositivo}")
        corpus = CorpusTokens(pasta / cls.ARQ_CORPUS, cfg.modelo.contexto)
        treinar(
            modelo, cfg,
            lambda: corpus.lote(lote, "treino", dispositivo),
            lambda: corpus.lote(lote, "validacao", dispositivo),
            dispositivo, passos=passos_pretreino, log=log,
        )

        if conversas and passos_chat > 0:
            log("4/4 Ajuste de conversa (o modelo aprende a responder)…")
            chat = ConjuntoConversas(tok, conversas, cfg.modelo.contexto)
            leitura = ConjuntoConversas(tok, com_memoria, cfg.modelo.contexto)

            def mistura():
                # 50% conversas, 25% leitura de memória, 25% texto livre (para não esquecer)
                r = random.random()
                if r < 0.25:
                    return corpus.lote(lote, "treino", dispositivo)
                if r < 0.5:
                    return leitura.lote(lote, dispositivo)
                return chat.lote(lote, dispositivo)
            treinar(modelo, cfg, mistura, None, dispositivo, passos=passos_chat,
                    lr=cfg.treino.lr / 3, aquecimento=20, log=log)
        else:
            log("4/4 (sem conversas: pulando o ajuste de chat)")

        salvar_checkpoint(modelo, cfg, pasta / cls.ARQ_MODELO, extra={"versao": 0})
        (pasta / "versoes").mkdir(exist_ok=True)
        shutil.copy(pasta / cls.ARQ_MODELO, pasta / "versoes" / "v0000.pt")
        log(f"Pronto! Cérebro salvo em {pasta}/")
        return cls(pasta, dispositivo)

    # ================================================================ conversa
    def _contextos(self, mensagem: str) -> list[Trecho]:
        """Memórias ensinadas + frases da biblioteca, das mais às menos relevantes."""
        ap = self.cfg.aprendizado
        itens = [Trecho("", None, m) for m in self.memoria.buscar(mensagem, k=ap.memorias_no_contexto)]
        itens += self.biblioteca.frases_relevantes(mensagem, n_frases=ap.trechos_no_contexto)
        chaves = set(raizes(mensagem))
        if chaves:
            itens.sort(key=lambda t: len(chaves & set(raizes(t.texto))) / len(chaves), reverse=True)
        return itens

    @staticmethod
    def _para_prompt(t: Trecho) -> str:
        return f"{t.citacao()}: {t.texto}" if t.documento else t.texto

    def _preparar(self, mensagem: str, sessao: str,
                  contextos: list[Trecho] | None = None) -> tuple[list[int], list[Trecho], int]:
        """Monta o prompt sem nunca cortar as instruções do sistema.

        A resposta tem um espaço mínimo garantido (1/3 do contexto). O resto é do
        prompt: se não couber, saem primeiro os turnos antigos, depois as memórias e
        trechos menos relevantes e, por último, o começo de uma mensagem muito longa.
        Devolve (ids, contextos usados, máximo de tokens para a resposta).
        """
        ctx = self.cfg.modelo.contexto
        limite = ctx - min(self.cfg.geracao.max_tokens, ctx // 3)
        contextos = list(self._contextos(mensagem) if contextos is None else contextos)
        historico = self.sessoes.get(sessao, [])
        msgs = historico + [{"papel": "usuario", "texto": mensagem}]
        while True:
            ids, _ = formatar_conversa(self.tok, msgs, memorias=[self._para_prompt(c) for c in contextos],
                                       para_gerar=True)
            if len(ids) <= limite:
                break
            if len(msgs) > 1:
                msgs = msgs[2:] if len(msgs) > 2 else msgs[-1:]
            elif contextos:
                contextos = contextos[:-1]
            else:
                texto = msgs[0]["texto"]
                corte = max(1, len(texto) * 4 // 5)
                msgs = [{"papel": "usuario", "texto": texto[-corte:]}]
                if corte == 1:
                    break
        return ids, contextos, max(1, ctx - len(ids))

    def responder_stream(self, mensagem: str, sessao: str = "padrao", admin: bool = True) -> Iterator[dict]:
        """Gera a resposta em pedaços. O último evento traz {'fim': True, 'id': ...}.

        `admin=False` (usuário comum): fatos ensinados ficam aguardando aprovação.
        """
        mensagem = mensagem.strip()
        fonte = "modelo"
        contextos: list[Trecho] = []

        bloqueio = self.filtro.verificar(mensagem)
        fato = extrair_ensino(mensagem) if not bloqueio else None
        ferramenta = usar_ferramentas(mensagem) if not (fato or bloqueio) else None
        if bloqueio:
            resposta, fonte = bloqueio, "filtro"
            yield {"texto": resposta}
        elif fato:
            self.memoria.lembrar(fato, fonte="conversa", sessao=sessao, aprovada=admin)
            resposta = (f"Entendido! Vou lembrar disso: {fato}" if admin else
                        f"Anotei: {fato}. Vou passar a usar depois que o administrador aprovar.")
            fonte = "memoria"
            yield {"texto": resposta}
        elif ferramenta:
            fonte, resposta = ferramenta
            yield {"texto": resposta}
        else:
            # a checagem de fidelidade usa tudo o que foi encontrado, mesmo o que não
            # coube no prompt: se o modelo nem viu o livro, responder pelo livro é o certo
            contextos = self._contextos(mensagem)
            ids, _, max_novos = self._preparar(mensagem, sessao, contextos)
            geracao = dataclasses.replace(self.cfg.geracao,
                                          max_tokens=min(self.cfg.geracao.max_tokens, max_novos))
            gerados: list[int] = []
            ja_enviado = ""
            for tid in self.modelo.gerar(ids, geracao, parar_em=self._parar):
                gerados.append(tid)
                texto = self.tok.decodificar(gerados)
                if "\ufffd" in texto[len(ja_enviado):]:  # espera fechar caracteres UTF-8
                    continue
                if self.filtro.verificar(texto):  # para assim que a saída bater no filtro
                    break
                yield {"texto": texto[len(ja_enviado):]}
                ja_enviado = texto
            resposta = self.tok.decodificar(gerados).strip()
            bloqueio = self.filtro.verificar(resposta)
            if bloqueio:
                resposta, fonte = RESPOSTA_PADRAO, "filtro"
                yield {"substituir": resposta}
            else:
                if resposta[len(ja_enviado):]:
                    yield {"texto": resposta[len(ja_enviado):]}
                ancorada = self._verificar_fidelidade(mensagem, resposta, contextos)
                if ancorada:
                    resposta, fonte = ancorada
                    yield {"substituir": resposta}

        historico = self.sessoes.setdefault(sessao, [])
        historico += [{"papel": "usuario", "texto": mensagem}, {"papel": "charloles", "texto": resposta}]
        del historico[:-20]
        id_ = self.memoria.registrar(mensagem, resposta, sessao)
        yield {
            "fim": True, "id": id_, "resposta": resposta, "fonte": fonte,
            "memorias": [c.texto for c in contextos if not c.documento],
            "fontes": [{"documento": c.documento, "pagina": c.pagina, "citacao": c.citacao()}
                       for c in contextos if c.documento],
        }

    def _verificar_fidelidade(self, pergunta: str, resposta: str,
                              contextos: list[Trecho]) -> tuple[str, str] | None:
        """Checagem anti-alucinação para respostas com memória ou biblioteca.

        Se uma memória/frase cobre a pergunta (≥ metade das palavras-chave) e a resposta
        traz palavras que não vêm nem dos contextos nem da pergunta, o modelo provavelmente
        inventou: respondemos com o próprio contexto, citando a fonte. Modelos maiores,
        que copiam bem, passam na checagem e quase nunca são substituídos.
        Devolve (resposta, fonte) ou None.
        """
        if not contextos or not self.cfg.aprendizado.verificar_fidelidade:
            return None
        chaves = set(raizes(pergunta))
        if not chaves:
            return None
        melhor = max(contextos, key=lambda c: len(chaves & set(raizes(c.texto))))
        if len(chaves & set(raizes(melhor.texto))) / len(chaves) < 0.5:
            return None
        apoio = set(chaves)
        for c in contextos:
            apoio |= set(raizes(c.texto))
        palavras = raizes(resposta)
        if palavras and sum(p in apoio for p in palavras) / len(palavras) >= 0.8:
            return None
        texto = melhor.texto.rstrip(".")
        if melhor.documento:
            return f"Segundo {melhor.citacao()}: {texto}.", "biblioteca"
        return f"Pelo que aprendi: {texto}.", "memoria"

    def responder(self, mensagem: str, sessao: str = "padrao", admin: bool = True) -> dict:
        final = {}
        for ev in self.responder_stream(mensagem, sessao, admin):
            final = ev
        return final

    def limpar_sessao(self, sessao: str = "padrao") -> None:
        self.sessoes.pop(sessao, None)

    # ============================================================ aprendizado
    def ensinar(self, fato: str, admin: bool = True, sessao: str | None = None) -> int | None:
        """Guarda um fato. De usuário comum, fica aguardando aprovação."""
        if self.filtro.verificar(fato):
            raise ValueError("Esse conteúdo foi bloqueado pelo filtro.")
        return self.memoria.lembrar(fato, fonte="ensinado", sessao=sessao, aprovada=admin)

    def avaliar(self, id_interacao: int, nota: int, correcao: str | None = None,
                admin: bool = True) -> bool:
        if correcao and self.filtro.verificar(correcao):
            raise ValueError("Essa correção foi bloqueada pelo filtro.")
        return self.memoria.avaliar(id_interacao, nota, correcao, aprovada=admin)

    # ===================================================== aprovação e LGPD
    def fila(self) -> list[dict]:
        return self.memoria.fila()

    def revisar(self, tipo: str, id_: int, aprovar: bool) -> bool:
        return self.memoria.revisar(tipo, id_, aprovar)

    def exportar_dados(self, sessao: str) -> dict:
        return self.memoria.dados_da_sessao(sessao)

    def apagar_dados(self, sessao: str) -> dict:
        """Apaga tudo de uma pessoa. O que já foi para os pesos só sai revertendo a versão."""
        self.sessoes.pop(sessao, None)
        resultado = self.memoria.apagar_sessao(sessao)
        if resultado["ja_nos_pesos"]:
            resultado["aviso"] = (
                f"{resultado['ja_nos_pesos']} item(ns) já tinham sido consolidados nos pesos. "
                "Para removê-los também do modelo, reverta para uma versão anterior a eles."
            )
        return resultado

    # ============================================ regeneração com segurança
    def _replay(self, ctx: int, lote: int):
        """Conhecimento antigo para revisar: conversas, leitura de memória e corpus."""
        antigos = (ler_conversas(self.pasta / self.ARQ_CONVERSAS) + self.memoria.exemplos_antigos()
                   + exemplos_com_memoria(100, semente=self.versao + 1))
        conj = ConjuntoConversas(self.tok, antigos, ctx) if antigos else None
        if conj is not None and not len(conj):
            conj = None
        corpus = (CorpusTokens(self.pasta / self.ARQ_CORPUS, ctx)
                  if (self.pasta / self.ARQ_CORPUS).exists() else None)
        dev = self.dispositivo

        def lote_replay():
            if conj and (corpus is None or random.random() < 0.5):
                return conj.lote(lote, dev)
            return corpus.lote(lote, "treino", dev)

        def medir_antigo(modelo) -> float:
            partes = []
            if conj:
                partes.append(avaliar(modelo, lambda: conj.lote(lote, dev), 5, dev))
            if corpus:
                partes.append(avaliar(modelo, lambda: corpus.lote(lote, "validacao", dev), 5, dev))
            return sum(partes) / len(partes) if partes else 0.0

        return lote_replay, medir_antigo, bool(conj or corpus)

    def _regenerar(self, *, base: CharlolesGPT, cfg: Config, lote_treino, medir_antigo, medir_novo,
                   passos: int, lr: float, tolerancia: float, motivo: str, exemplos: int,
                   ao_aceitar=None, log=print) -> dict:
        """Treina uma cópia de `base`; só troca o cérebro se ela passar na prova.

        Passa se melhorar no conteúdo novo sem piorar o antigo além da `tolerancia`.
        """
        def medir(modelo):
            torch.manual_seed(0)
            random.seed(0)
            np.random.seed(0)
            return medir_antigo(modelo), medir_novo(modelo)

        antigo_antes, novo_antes = medir(base)
        log(f"Antes  → conhecimento antigo: {antigo_antes:.4f} | novo: {novo_antes:.4f}")
        candidato = copy.deepcopy(base)
        treinar(candidato, cfg, lote_treino, None, self.dispositivo, passos=passos,
                lr=lr, lr_min=lr / 10, aquecimento=min(50, max(1, passos // 10)), log=log)
        antigo_depois, novo_depois = medir(candidato)
        log(f"Depois → conhecimento antigo: {antigo_depois:.4f} | novo: {novo_depois:.4f}")

        aceita = antigo_depois <= antigo_antes * (1 + tolerancia) and novo_depois < novo_antes
        arquivo = ""
        if aceita:
            self.versao += 1
            self.modelo, self.cfg = candidato, cfg
            pasta_v = self.pasta / "versoes"
            pasta_v.mkdir(exist_ok=True)
            arquivo = str(pasta_v / f"v{self.versao:04d}.pt")
            salvar_checkpoint(self.modelo, self.cfg, Path(arquivo), extra={"versao": self.versao})
            shutil.copy(arquivo, self.pasta / self.ARQ_MODELO)
            if ao_aceitar:
                ao_aceitar()
            self._podar_versoes()
            log(f"✅ Regeneração aceita: versão {self.versao}")
        else:
            log("↩️  Regeneração rejeitada: a versão atual foi mantida.")
        self.memoria.registrar_versao(arquivo, antigo_antes, antigo_depois, exemplos, aceita,
                                      f"{motivo}: novo {novo_antes:.4f}→{novo_depois:.4f}")
        return {
            "status": "aceita" if aceita else "rejeitada",
            "versao": self.versao,
            "exemplos": exemplos,
            "antigo": [antigo_antes, antigo_depois],
            "novo": [novo_antes, novo_depois],
        }

    def dormir(self, passos: int | None = None, log=print) -> dict:
        """Consolida o que foi aprendido nos pesos, com replay e validação."""
        ap = self.cfg.aprendizado
        novos, ids_inter, ids_mem = self.memoria.exemplos_para_aprender()
        if len(novos) < ap.min_exemplos:
            return {"status": "nada_a_aprender", "exemplos": len(novos)}

        ctx, dev = self.cfg.modelo.contexto, self.dispositivo
        lote = min(self.cfg.treino.lote, 8)
        conj_novos = ConjuntoConversas(self.tok, novos, ctx)
        lote_replay, medir_antigo, tem_replay = self._replay(ctx, lote)

        def lote_misto():
            if tem_replay and random.random() < ap.proporcao_replay:
                return lote_replay()
            return conj_novos.lote(lote, dev)

        return self._regenerar(
            base=self.modelo, cfg=self.cfg, lote_treino=lote_misto, medir_antigo=medir_antigo,
            medir_novo=lambda m: avaliar(m, lambda: conj_novos.lote(lote, dev), 5, dev),
            passos=passos or ap.passos_consolidacao, lr=ap.lr_consolidacao,
            tolerancia=ap.tolerancia_piora, motivo="dormir", exemplos=len(novos),
            ao_aceitar=lambda: self.memoria.marcar_consolidadas(ids_inter, ids_mem), log=log,
        )

    def ler(self, textos: list[str], passos: int | None = None, tolerancia: float | None = None,
            log=print) -> dict:
        """Continua o pré-treino com textos novos (livros), sem começar do zero.

        Metade dos lotes é texto novo; a outra metade revisa o que ela já sabia
        (conversas, leitura de memória e textos antigos), para não esquecer como conversar.
        Se aceita, os textos novos passam a fazer parte do corpus de revisão.
        """
        ctx, dev = self.cfg.modelo.contexto, self.dispositivo
        lote = self.cfg.treino.lote
        temporario = self.pasta / "leitura_nova.bin"
        n = tokenizar_corpus(self.tok, textos, temporario)
        try:
            if n < 4 * (ctx + 2):
                raise ValueError(f"Texto curto demais para ler ({n} tokens). Junte mais material: "
                                 f"pelo menos {4 * (ctx + 2)} tokens.")
            novo = CorpusTokens(temporario, ctx, fracao_validacao=0.1)
            log(f"Lendo {n:,} tokens novos".replace(",", "."))
            lote_replay, medir_antigo, tem_replay = self._replay(ctx, lote)

            def lote_misto():
                if tem_replay and random.random() < 0.5:
                    return lote_replay()
                return novo.lote(lote, "treino", dev)

            if passos is None:  # ~3 passadas pelo texto novo (metade dos lotes é dele)
                passos = int(min(5000, max(100, 3 * 2 * n / (lote * ctx))))

            def anexar_ao_corpus():
                # mesmo tokenizador → mesmo tipo de número: basta emendar os bytes
                with open(temporario, "rb") as origem, open(self.pasta / self.ARQ_CORPUS, "ab") as destino:
                    shutil.copyfileobj(origem, destino)

            return self._regenerar(
                base=self.modelo, cfg=self.cfg, lote_treino=lote_misto, medir_antigo=medir_antigo,
                medir_novo=lambda m: avaliar(m, lambda: novo.lote(lote, "validacao", dev), 10, dev),
                passos=passos, lr=self.cfg.treino.lr / 2,
                tolerancia=self.cfg.aprendizado.tolerancia_piora * 2 if tolerancia is None else tolerancia,
                motivo="ler", exemplos=n, ao_aceitar=anexar_ao_corpus, log=log,
            )
        finally:
            for arq in (temporario, Path(str(temporario) + ".dtype")):
                arq.unlink(missing_ok=True)

    def ampliar_contexto(self, novo: int, passos: int | None = None, log=print) -> dict:
        """Aumenta a memória de curto prazo de um cérebro já treinado.

        O RoPE permite ler janelas maiores, mas o modelo precisa praticar: treinamos em
        janelas longas de texto e em conversas longas (várias conversas emendadas).
        """
        atual = self.cfg.modelo.contexto
        if novo <= atual:
            raise ValueError(f"O contexto atual já é {atual}. Escolha um valor maior.")
        cfg = copy.deepcopy(self.cfg)
        cfg.modelo.contexto = novo
        base = CharlolesGPT(cfg.modelo).to(self.dispositivo)
        base.load_state_dict(self.modelo.state_dict())  # RoPE é recalculado para o novo tamanho
        dev = self.dispositivo
        lote = max(1, self.cfg.treino.lote * atual // novo)  # mesma memória por lote
        corpus = CorpusTokens(self.pasta / self.ARQ_CORPUS, novo)
        if len(corpus.dados) < 100 * novo:
            n = f"{len(corpus.dados):,}".replace(",", ".")
            log(f"Aviso: o corpus tem só {n} tokens; para praticar janelas de {novo} tokens "
                f"o ideal é ter pelo menos {100 * novo:,} (use o comando ler).".replace(",", "."))
        if passos is None:
            # ~2 passadas pelo corpus: mais que isso, com pouco texto, ela decora em vez de aprender
            passos = int(min(1000, max(50, 2 * len(corpus.dados) / (lote * novo))))
            log(f"Praticando {passos} passos com janelas de {novo} tokens")

        conversas = ler_conversas(self.pasta / self.ARQ_CONVERSAS) + self.memoria.exemplos_antigos()
        rng = random.Random(0)
        longas = [sum(rng.sample(conversas, min(len(conversas), rng.randint(3, 8))), [])
                  for _ in range(200)] if conversas else []
        conj = ConjuntoConversas(self.tok, conversas + longas + exemplos_com_memoria(300), novo)

        def lote_misto():
            return corpus.lote(lote, "treino", dev) if random.random() < 0.5 else conj.lote(lote, dev)

        return self._regenerar(
            base=base, cfg=cfg, lote_treino=lote_misto,
            medir_antigo=lambda m: avaliar(m, lambda: conj.lote(lote, dev), 5, dev),
            medir_novo=lambda m: avaliar(m, lambda: corpus.lote(lote, "validacao", dev), 5, dev),
            passos=passos, lr=self.cfg.treino.lr / 3,
            tolerancia=self.cfg.aprendizado.tolerancia_piora, motivo=f"contexto {atual}→{novo}",
            exemplos=0, log=log,
        )

    def _podar_versoes(self) -> None:
        versoes = sorted((self.pasta / "versoes").glob("v*.pt"))
        manter = self.cfg.aprendizado.versoes_guardadas
        # v0000 (o cérebro original) é sempre mantida, mais as `manter` mais recentes
        for v in versoes[1:max(1, len(versoes) - manter)]:
            v.unlink()

    def listar_versoes(self) -> list[str]:
        return [p.stem for p in sorted((self.pasta / "versoes").glob("v*.pt"))]

    def reverter(self, versao: str) -> None:
        arq = self.pasta / "versoes" / f"{versao}.pt"
        if not arq.exists():
            raise FileNotFoundError(f"Versão {versao} não existe. Disponíveis: {self.listar_versoes()}")
        shutil.copy(arq, self.pasta / self.ARQ_MODELO)
        self.modelo, self.cfg, extra = carregar_checkpoint(self.pasta / self.ARQ_MODELO, self.dispositivo)
        self.versao = extra.get("versao", 0)

    def estado(self) -> dict:
        return {
            "versao": self.versao,
            "parametros": self.modelo.num_parametros(),
            "dispositivo": self.dispositivo,
            "contexto": self.cfg.modelo.contexto,
            "vocabulario": self.tok.tamanho,
            "biblioteca": self.biblioteca.estatisticas(),
            "versoes": self.listar_versoes(),
            "atualizado": time.ctime((self.pasta / self.ARQ_MODELO).stat().st_mtime),
            **self.memoria.estatisticas(),
        }
