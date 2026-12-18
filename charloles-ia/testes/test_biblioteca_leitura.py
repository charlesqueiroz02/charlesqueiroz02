"""Testes da biblioteca, do comando ler e do contexto maior."""
import sys
import zipfile
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from charloles.biblioteca import Biblioteca, dividir_em_trechos, extrair_paginas  # noqa: E402
from charloles.cerebro import Charloles  # noqa: E402
from charloles.treino import carregar_checkpoint  # noqa: E402

TEXTOS = ["A Charloles IA é uma inteligência artificial brasileira. Ela aprende com as conversas. " * 40]
CONVERSAS = [[{"papel": "usuario", "texto": "Quem é você?"},
              {"papel": "charloles", "texto": "Eu sou a Charloles IA."}]]
LIVRO = ("Capítulo um. A Revolução Francesa começou em 1789 com a queda da Bastilha. "
         "O rei Luís XVI foi deposto. Napoleão Bonaparte assumiu o poder em 1799. ") * 3


def pdf_simples(caminho: Path, paginas: list[str]) -> None:
    """Escreve um PDF de verdade, com uma linha de texto por página."""
    objs = ["<< /Type /Catalog /Pages 2 0 R >>", None,
            "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"]
    kids = []
    for texto in paginas:
        conteudo = f"BT /F1 12 Tf 50 700 Td ({texto}) Tj ET".encode("cp1252")
        objs.append(f"<< /Length {len(conteudo)} >>\nstream\n".encode() + conteudo + b"\nendstream")
        objs.append(f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
                    f"/Resources << /Font << /F1 3 0 R >> >> /Contents {len(objs)} 0 R >>")
        kids.append(len(objs))
    objs[1] = f"<< /Type /Pages /Kids [{' '.join(f'{k} 0 R' for k in kids)}] /Count {len(kids)} >>"
    saida, posicoes = bytearray(b"%PDF-1.4\n"), []
    for i, o in enumerate(objs, 1):
        posicoes.append(len(saida))
        saida += f"{i} 0 obj\n".encode() + (o if isinstance(o, bytes) else o.encode()) + b"\nendobj\n"
    xref = len(saida)
    saida += f"xref\n0 {len(objs) + 1}\n0000000000 65535 f \n".encode()
    saida += b"".join(f"{p:010d} 00000 n \n".encode() for p in posicoes)
    saida += f"trailer << /Size {len(objs) + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF".encode()
    caminho.write_bytes(bytes(saida))


def docx_simples(caminho: Path, paragrafos: list[str]) -> None:
    ns = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
    corpo = "".join(f"<w:p><w:r><w:t>{p}</w:t></w:r></w:p>" for p in paragrafos)
    with zipfile.ZipFile(caminho, "w") as z:
        z.writestr("word/document.xml", f'<?xml version="1.0"?><w:document {ns}><w:body>{corpo}</w:body></w:document>')


# ------------------------------------------------------------------ biblioteca
def test_extrai_pdf_com_paginas_e_docx(tmp_path):
    pdf_simples(tmp_path / "historia.pdf", ["A Bastilha caiu em 1789.", "Napoleao subiu ao poder em 1799."])
    paginas = extrair_paginas(tmp_path / "historia.pdf")
    assert [p for p, _ in paginas] == [1, 2] and "1799" in paginas[1][1]
    docx_simples(tmp_path / "manual.docx", ["Primeiro parágrafo.", "O horário é das 9h às 18h."])
    assert "9h às 18h" in extrair_paginas(tmp_path / "manual.docx")[0][1]


def test_trechos_com_sobreposicao_e_pagina():
    paginas = [(1, " ".join(f"p1w{i}" for i in range(100))), (2, " ".join(f"p2w{i}" for i in range(100)))]
    trechos = dividir_em_trechos(paginas, palavras=80, sobreposicao=20)
    assert [p for p, _ in trechos] == [1, 1, 2, 2]                   # nunca atravessa a página
    assert trechos[0][1].split()[-20:] == trechos[1][1].split()[:20]   # sobreposição
    assert sum(len(t.split()) for _, t in trechos) >= 200


def test_busca_sem_acento_e_cita_fonte(tmp_path):
    (tmp_path / "Historia_da_Franca.txt").write_text(LIVRO, encoding="utf-8")
    pdf_simples(tmp_path / "outro.pdf", ["Receita de bolo de cenoura com chocolate."])
    bib = Biblioteca(tmp_path / "b.db")
    d = bib.adicionar(tmp_path / "Historia_da_Franca.txt")
    bib.adicionar(tmp_path / "outro.pdf")
    assert d["titulo"] == "Historia da Franca"
    frases = bib.frases_relevantes("Quando começou a revolucao francesa?")
    assert frases[0].texto == "A Revolução Francesa começou em 1789 com a queda da Bastilha."
    assert frases[0].citacao() == "«Historia da Franca»"
    pdf_simples(tmp_path / "planos.pdf", ["O plano Basico custa 29 reais.", "O plano Premium custa 59 reais."])
    bib.adicionar(tmp_path / "planos.pdf")
    assert bib.frases_relevantes("quanto custa o plano premium")[0].citacao() == "«planos», p. 2"
    bolo = bib.frases_relevantes("bolo de cenoura")[0]
    assert bolo.citacao() == "«outro», p. 1"
    assert bib.frases_relevantes("física quântica") == []
    assert bib.remover(d["id"]) and bib.frases_relevantes("revolução francesa") == []


@pytest.fixture(scope="module")
def pasta(tmp_path_factory):
    p = tmp_path_factory.mktemp("cerebro")
    Charloles.criar(p, TEXTOS, CONVERSAS, preset="mini", tamanho_vocab=400, contexto=128,
                    passos_pretreino=5, passos_chat=5, lote=2, dispositivo="cpu", log=lambda *_: None)
    return p


def test_criar_com_contexto(pasta):
    assert Charloles(pasta, "cpu").cfg.modelo.contexto == 128


def test_conversa_usa_e_cita_a_biblioteca(pasta, tmp_path):
    ia = Charloles(pasta, "cpu")
    (tmp_path / "Historia.txt").write_text(LIVRO, encoding="utf-8")
    ia.biblioteca.adicionar(tmp_path / "Historia.txt")
    # o modelo de teste não sabe nada: a checagem de fidelidade responde pelo livro
    ia.modelo.gerar = lambda ids, cfg, parar_em=None: iter(ia.tok.codificar(" Foi em 1500."))
    r = ia.responder("Quando começou a Revolução Francesa?")
    assert r["fonte"] == "biblioteca"
    assert r["resposta"] == "Segundo «Historia»: A Revolução Francesa começou em 1789 com a queda da Bastilha."
    assert r["fontes"][0]["citacao"] == "«Historia»"


# ------------------------------------------------------------------------ ler
def test_ler_aceita_e_cresce_o_corpus(pasta):
    ia = Charloles(pasta, "cpu")
    corpus = pasta / "corpus.bin"
    antes = corpus.stat().st_size
    r = ia.ler([LIVRO * 10], passos=30, tolerancia=1.0, log=lambda *_: None)
    assert r["status"] == "aceita" and r["novo"][1] < r["novo"][0]
    assert corpus.stat().st_size > antes                       # o livro entrou na revisão
    assert not (pasta / "leitura_nova.bin").exists()           # arquivo temporário apagado
    assert Charloles(pasta, "cpu").versao == r["versao"]       # nova versão persistida


def test_ler_texto_curto_demais(pasta):
    with pytest.raises(ValueError, match="curto demais"):
        Charloles(pasta, "cpu").ler(["oi"], log=lambda *_: None)


def test_rejeitada_nao_muda_nada(pasta):
    ia = Charloles(pasta, "cpu")
    versao, tamanho = ia.versao, (pasta / "corpus.bin").stat().st_size
    r = ia.ler([LIVRO * 10], passos=1, tolerancia=-1.0, log=lambda *_: None)  # impossível passar
    assert r["status"] == "rejeitada" and ia.versao == versao
    assert (pasta / "corpus.bin").stat().st_size == tamanho


# ------------------------------------------------------------ contexto maior
def test_ampliar_contexto(pasta):
    ia = Charloles(pasta, "cpu")
    with pytest.raises(ValueError):
        ia.ampliar_contexto(64)
    ia.cfg.aprendizado.tolerancia_piora = 10.0  # modelo de teste: aceita para checar a mecânica
    r = ia.ampliar_contexto(512, passos=20, log=lambda *_: None)
    assert r["status"] == "aceita"
    assert ia.cfg.modelo.contexto == 512
    _, cfg, _ = carregar_checkpoint(pasta / "atual.pt")
    assert cfg.modelo.contexto == 512                           # salvo no checkpoint
    ids, _, max_novos = ia._preparar("Quem é você?", "y")
    assert len(ids) + max_novos <= 512
    # com mais contexto, a frase do livro cabe no prompt
    ids, usados, _ = ia._preparar("Quando começou a Revolução Francesa?", "z")
    assert any("Bastilha" in t.texto for t in usados) and "Bastilha" in ia.tok.decodificar(ids)
    assert ia.responder("Quem é você?")["fim"]


# ------------------------------------------------------------------- servidor
def test_api_biblioteca(pasta, tmp_path, monkeypatch):
    from fastapi.testclient import TestClient

    from charloles.servidor import criar_app

    monkeypatch.setenv("CHARLOLES_CHAVE_ADMIN", "adm")
    monkeypatch.setenv("CHARLOLES_CHAVE", "usu")
    c = TestClient(criar_app(str(pasta)))
    adm, usu = {"Authorization": "Bearer adm"}, {"Authorization": "Bearer usu"}
    pdf_simples(tmp_path / "x.pdf", ["O escritorio abre as 8h."])
    arquivo = {"arquivo": ("../../malicioso.pdf", (tmp_path / "x.pdf").read_bytes(), "application/pdf")}
    assert c.post("/api/biblioteca", files=arquivo, headers=usu).status_code == 403
    r = c.post("/api/biblioteca", files=arquivo, headers=adm)
    assert r.status_code == 200 and r.json()["titulo"] == "malicioso"
    assert (pasta / "biblioteca" / "malicioso.pdf").exists()          # nunca fora da pasta
    assert c.post("/api/biblioteca", files={"arquivo": ("a.exe", b"MZ", "x")}, headers=adm).status_code == 422
    assert c.post("/api/biblioteca", files={"arquivo": ("vazio.pdf", b"lixo", "x")}, headers=adm).status_code == 422
    docs = c.get("/api/biblioteca", headers=adm).json()
    assert any(d["titulo"] == "malicioso" for d in docs["documentos"])
    assert c.delete(f"/api/biblioteca/{r.json()['id']}", headers=adm).json() == {"ok": True}
