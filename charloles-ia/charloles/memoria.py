"""Memória da Charloles (SQLite, sem serviços externos).

- memorias: fatos que ela aprendeu (ensinados ou extraídos), recuperados por BM25 e
  colocados no contexto da conversa (RAG). É o aprendizado *imediato*.
- interacoes: cada pergunta/resposta, com avaliação e correção do usuário. É a matéria-
  -prima do aprendizado *profundo* (consolidação nos pesos durante o "sono").
- versoes: histórico das regenerações do cérebro.

Aprovação: fatos e correções vindos de usuários comuns ficam "pendentes" até o
administrador aprovar. Só o que foi aprovado é usado nas respostas e vai para os pesos.
"""
from __future__ import annotations

import math
import re
import sqlite3
import time
import unicodedata
from collections import Counter
from pathlib import Path

PARADAS = set(
    "a o e de da do das dos em no na nos nas um uma uns umas para por com sem que se é "
    "ao à às aos os as ou mas como mais menos muito já não sim eu tu ele ela nós vós eles "
    "elas me te lhe meu minha seu sua isso isto esse essa este esta qual quais quem onde "
    "quando foi ser ter há são está estão era "
    # palavras de pedido: dizem COMO se pergunta, não SOBRE O QUE
    "posso pode podemos podem quero quiser queria gostaria preciso saber dizer diga fale "
    "conte explique você vocês vc".split()
)


def normalizar(texto: str) -> list[str]:
    """Palavras-chave: minúsculas, sem acento e sem palavras vazias (de, que, o…)."""
    texto = unicodedata.normalize("NFKD", texto.lower())
    texto = "".join(c for c in texto if not unicodedata.combining(c))
    return [t for t in re.findall(r"\w+", texto) if t not in PARADAS and len(t) > 1]


TAMANHO_RAIZ = 5


def raizes(texto: str) -> list[str]:
    """Raiz de cada palavra-chave (os primeiros 5 caracteres).

    Junta as variações de uma palavra: cancelar/cancelamento → "cance",
    plano/planos → "plano", começou/começa → "comec". Simples, mas ajuda muito a
    achar a resposta escrita com outras palavras.
    """
    return [p[:TAMANHO_RAIZ] for p in normalizar(texto)]


class Memoria:
    def __init__(self, caminho: str | Path) -> None:
        Path(caminho).parent.mkdir(parents=True, exist_ok=True)
        self.db = sqlite3.connect(str(caminho), check_same_thread=False)
        self.db.row_factory = sqlite3.Row
        self.db.executescript(
            """
            CREATE TABLE IF NOT EXISTS memorias (
                id INTEGER PRIMARY KEY, texto TEXT NOT NULL UNIQUE, fonte TEXT,
                criado REAL, usos INTEGER DEFAULT 0, consolidada INTEGER DEFAULT 0);
            CREATE TABLE IF NOT EXISTS interacoes (
                id INTEGER PRIMARY KEY, sessao TEXT, pergunta TEXT, resposta TEXT,
                avaliacao INTEGER DEFAULT 0, correcao TEXT, criado REAL,
                consolidada INTEGER DEFAULT 0);
            CREATE TABLE IF NOT EXISTS versoes (
                id INTEGER PRIMARY KEY, arquivo TEXT, criado REAL, perda_antes REAL,
                perda_depois REAL, exemplos INTEGER, aceita INTEGER, nota TEXT);
            """
        )
        # migração de bancos antigos (antes da aprovação e do apagamento por pessoa)
        self._coluna("memorias", "status", "TEXT DEFAULT 'aprovada'")
        self._coluna("memorias", "sessao", "TEXT")
        self._coluna("interacoes", "revisao", "TEXT")
        self.db.execute("UPDATE interacoes SET revisao = 'aprovada' WHERE revisao IS NULL "
                        "AND (avaliacao > 0 OR correcao IS NOT NULL)")
        self.db.commit()
        self._indice: tuple | None = None

    def _coluna(self, tabela: str, coluna: str, tipo: str) -> None:
        existentes = {r[1] for r in self.db.execute(f"PRAGMA table_info({tabela})")}
        if coluna not in existentes:
            self.db.execute(f"ALTER TABLE {tabela} ADD COLUMN {coluna} {tipo}")

    # --------------------------------------------------------------- memórias
    def lembrar(self, texto: str, fonte: str = "ensinado", sessao: str | None = None,
                aprovada: bool = True) -> int | None:
        texto = texto.strip()
        if not texto:
            return None
        cur = self.db.execute(
            "INSERT OR IGNORE INTO memorias (texto, fonte, criado, status, sessao) VALUES (?, ?, ?, ?, ?)",
            (texto, fonte, time.time(), "aprovada" if aprovada else "pendente", sessao),
        )
        self.db.commit()
        self._indice = None
        return cur.lastrowid if cur.rowcount else None

    def esquecer(self, id_memoria: int) -> None:
        self.db.execute("DELETE FROM memorias WHERE id = ?", (id_memoria,))
        self.db.commit()
        self._indice = None

    def listar_memorias(self, limite: int = 100) -> list[dict]:
        rows = self.db.execute(
            "SELECT * FROM memorias WHERE status = 'aprovada' ORDER BY id DESC LIMIT ?", (limite,)
        ).fetchall()
        return [dict(r) for r in rows]

    def _montar_indice(self):
        rows = self.db.execute("SELECT id, texto FROM memorias WHERE status = 'aprovada'").fetchall()
        docs = [(r["id"], r["texto"], Counter(raizes(r["texto"]))) for r in rows]
        df: Counter = Counter()
        for _, _, tf in docs:
            df.update(tf.keys())
        media = sum(sum(tf.values()) for _, _, tf in docs) / max(1, len(docs))
        self._indice = (docs, df, media)

    def buscar(self, consulta: str, k: int = 3, minimo: float = 0.5) -> list[str]:
        """BM25 clássico: rápido, explicável e ótimo para milhares de fatos."""
        if self._indice is None:
            self._montar_indice()
        docs, df, media = self._indice
        termos = raizes(consulta)
        if not docs or not termos:
            return []
        N, k1, b = len(docs), 1.5, 0.75
        pontuados = []
        for id_, texto, tf in docs:
            tam = sum(tf.values())
            s = 0.0
            for t in termos:
                if t in tf:
                    idf = math.log(1 + (N - df[t] + 0.5) / (df[t] + 0.5))
                    s += idf * tf[t] * (k1 + 1) / (tf[t] + k1 * (1 - b + b * tam / max(media, 1)))
            if s >= minimo:
                pontuados.append((s, id_, texto))
        pontuados.sort(reverse=True)
        escolhidos = pontuados[:k]
        if escolhidos:
            self.db.executemany(
                "UPDATE memorias SET usos = usos + 1 WHERE id = ?", [(i,) for _, i, _ in escolhidos]
            )
            self.db.commit()
        return [t for _, _, t in escolhidos]

    # ------------------------------------------------------------- interações
    def registrar(self, pergunta: str, resposta: str, sessao: str = "padrao") -> int:
        cur = self.db.execute(
            "INSERT INTO interacoes (sessao, pergunta, resposta, criado) VALUES (?, ?, ?, ?)",
            (sessao, pergunta, resposta, time.time()),
        )
        self.db.commit()
        return cur.lastrowid

    def avaliar(self, id_interacao: int, nota: int, correcao: str | None = None,
                aprovada: bool = True) -> bool:
        cur = self.db.execute(
            "UPDATE interacoes SET avaliacao = ?, correcao = COALESCE(?, correcao), revisao = ? "
            "WHERE id = ? AND revisao IS NOT 'rejeitada'",
            (max(-1, min(1, nota)), correcao, "aprovada" if aprovada else "pendente", id_interacao),
        )
        self.db.commit()
        return cur.rowcount > 0

    def exemplos_para_aprender(self) -> tuple[list[list[dict]], list[int], list[int]]:
        """Conversas aprovadas/corrigidas e fatos ensinados ainda não consolidados."""
        conversas, ids_inter, ids_mem = [], [], []
        for r in self.db.execute(
            "SELECT * FROM interacoes WHERE consolidada = 0 AND revisao = 'aprovada' "
            "AND (avaliacao > 0 OR correcao IS NOT NULL)"
        ):
            resposta = r["correcao"] or r["resposta"]
            conversas.append([
                {"papel": "usuario", "texto": r["pergunta"]},
                {"papel": "charloles", "texto": resposta},
            ])
            ids_inter.append(r["id"])
        for r in self.db.execute("SELECT * FROM memorias WHERE consolidada = 0 AND status = 'aprovada'"):
            fato = r["texto"]
            # vários jeitos de perguntar o mesmo fato: o conhecimento fica nos pesos,
            # não preso a uma única frase
            for pergunta in (
                "O que você sabe sobre " + _assunto(fato) + "?",
                "Me fale sobre " + _assunto(fato) + ".",
                "Lembre que " + fato[0].lower() + fato[1:],
            ):
                resposta = fato if not pergunta.startswith("Lembre") else "Entendido! Vou lembrar disso: " + fato
                conversas.append([{"papel": "usuario", "texto": pergunta},
                                  {"papel": "charloles", "texto": resposta}])
            # e o fato como fala livre, sem pergunta
            conversas.append([{"papel": "charloles", "texto": fato}])
            ids_mem.append(r["id"])
        return conversas, ids_inter, ids_mem

    def exemplos_antigos(self, limite: int = 200) -> list[list[dict]]:
        """Conversas já consolidadas: usadas como replay para não esquecer."""
        rows = self.db.execute(
            "SELECT * FROM interacoes WHERE consolidada = 1 ORDER BY RANDOM() LIMIT ?", (limite,)
        ).fetchall()
        return [[{"papel": "usuario", "texto": r["pergunta"]},
                 {"papel": "charloles", "texto": r["correcao"] or r["resposta"]}] for r in rows]

    def marcar_consolidadas(self, ids_inter: list[int], ids_mem: list[int]) -> None:
        self.db.executemany("UPDATE interacoes SET consolidada = 1 WHERE id = ?", [(i,) for i in ids_inter])
        self.db.executemany("UPDATE memorias SET consolidada = 1 WHERE id = ?", [(i,) for i in ids_mem])
        self.db.commit()

    # ------------------------------------------------------- fila de aprovação
    def fila(self) -> list[dict]:
        """O que usuários comuns ensinaram/corrigiram e espera o administrador."""
        itens = [
            {"tipo": "fato", "id": r["id"], "texto": r["texto"], "sessao": r["sessao"], "criado": r["criado"]}
            for r in self.db.execute("SELECT * FROM memorias WHERE status = 'pendente' ORDER BY id")
        ]
        for r in self.db.execute(
            "SELECT * FROM interacoes WHERE revisao = 'pendente' AND (avaliacao > 0 OR correcao IS NOT NULL) "
            "ORDER BY id"
        ):
            itens.append({
                "tipo": "correcao" if r["correcao"] else "aprovacao", "id": r["id"],
                "pergunta": r["pergunta"], "texto": r["correcao"] or r["resposta"],
                "sessao": r["sessao"], "criado": r["criado"],
            })
        return itens

    def revisar(self, tipo: str, id_: int, aprovar: bool) -> bool:
        if tipo == "fato":
            if aprovar:
                cur = self.db.execute(
                    "UPDATE memorias SET status = 'aprovada' WHERE id = ? AND status = 'pendente'", (id_,))
            else:
                cur = self.db.execute("DELETE FROM memorias WHERE id = ? AND status = 'pendente'", (id_,))
            self._indice = None
        else:
            cur = self.db.execute(
                "UPDATE interacoes SET revisao = ? WHERE id = ? AND revisao = 'pendente'",
                ("aprovada" if aprovar else "rejeitada", id_),
            )
        self.db.commit()
        return cur.rowcount > 0

    # ------------------------------------------------------------ LGPD
    def dados_da_sessao(self, sessao: str) -> dict:
        """Tudo que está guardado de uma pessoa (direito de acesso)."""
        conversas = [dict(r) for r in self.db.execute(
            "SELECT id, pergunta, resposta, avaliacao, correcao, criado, consolidada "
            "FROM interacoes WHERE sessao = ? ORDER BY id", (sessao,))]
        fatos = [dict(r) for r in self.db.execute(
            "SELECT id, texto, status, criado, consolidada FROM memorias WHERE sessao = ? ORDER BY id",
            (sessao,))]
        return {"sessao": sessao, "conversas": conversas, "fatos_ensinados": fatos}

    def apagar_sessao(self, sessao: str) -> dict:
        """Apaga conversas e fatos de uma pessoa (direito de eliminação)."""
        ja_nos_pesos = self.db.execute(
            "SELECT (SELECT COUNT(*) FROM interacoes WHERE sessao = ? AND consolidada = 1)"
            " + (SELECT COUNT(*) FROM memorias WHERE sessao = ? AND consolidada = 1)",
            (sessao, sessao)).fetchone()[0]
        conversas = self.db.execute("DELETE FROM interacoes WHERE sessao = ?", (sessao,)).rowcount
        fatos = self.db.execute("DELETE FROM memorias WHERE sessao = ?", (sessao,)).rowcount
        self.db.commit()
        self._indice = None
        return {"conversas_apagadas": conversas, "fatos_apagados": fatos, "ja_nos_pesos": ja_nos_pesos}

    # ----------------------------------------------------------------- versões
    def registrar_versao(self, arquivo, antes, depois, exemplos, aceita, nota="") -> None:
        self.db.execute(
            "INSERT INTO versoes (arquivo, criado, perda_antes, perda_depois, exemplos, aceita, nota)"
            " VALUES (?, ?, ?, ?, ?, ?, ?)",
            (arquivo, time.time(), antes, depois, exemplos, int(aceita), nota),
        )
        self.db.commit()

    def estatisticas(self) -> dict:
        q = lambda sql: self.db.execute(sql).fetchone()[0]  # noqa: E731
        return {
            "memorias": q("SELECT COUNT(*) FROM memorias WHERE status = 'aprovada'"),
            "interacoes": q("SELECT COUNT(*) FROM interacoes"),
            "aprovadas": q("SELECT COUNT(*) FROM interacoes WHERE avaliacao > 0"),
            "reprovadas": q("SELECT COUNT(*) FROM interacoes WHERE avaliacao < 0"),
            "corrigidas": q("SELECT COUNT(*) FROM interacoes WHERE correcao IS NOT NULL"),
            "pendentes_consolidar": q(
                "SELECT COUNT(*) FROM interacoes WHERE consolidada = 0 AND revisao = 'aprovada' "
                "AND (avaliacao > 0 OR correcao IS NOT NULL)"
            ) + q("SELECT COUNT(*) FROM memorias WHERE consolidada = 0 AND status = 'aprovada'"),
            "aguardando_aprovacao": q("SELECT COUNT(*) FROM memorias WHERE status = 'pendente'") + q(
                "SELECT COUNT(*) FROM interacoes WHERE revisao = 'pendente' "
                "AND (avaliacao > 0 OR correcao IS NOT NULL)"),
            "regeneracoes_aceitas": q("SELECT COUNT(*) FROM versoes WHERE aceita = 1"),
            "regeneracoes_rejeitadas": q("SELECT COUNT(*) FROM versoes WHERE aceita = 0"),
        }

    def historico_versoes(self) -> list[dict]:
        return [dict(r) for r in self.db.execute("SELECT * FROM versoes ORDER BY id DESC LIMIT 20")]


def _assunto(fato: str) -> str:
    """Palavras-chave do fato (sem artigos/preposições), para formular perguntas."""
    chaves = [p for p in re.findall(r"\w+", fato) if p.lower() not in PARADAS]
    return " ".join(chaves[:4]) or fato
