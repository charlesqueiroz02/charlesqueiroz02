"""API HTTP + interface web da Charloles (FastAPI).

Papéis
------
- CHARLOLES_CHAVE_ADMIN: chave do administrador (pode tudo).
- CHARLOLES_CHAVE: chave dos usuários (conversar, avaliar, sugerir fatos, ver/apagar
  os próprios dados). Fatos e correções de usuários esperam aprovação do administrador.
- Só CHARLOLES_CHAVE definida (sem a de admin): quem tem a chave é administrador
  (comportamento antigo).
- Nenhuma chave: acesso livre como administrador (uso no próprio computador).
O app envia o cabeçalho `Authorization: Bearer <chave>`.

Rotas de todos
  GET  /api/papel                      {"papel": "admin" | "usuario"}
  POST /api/conversar                  {"mensagem", "sessao"} → resposta completa
  POST /api/conversar/stream           idem, em Server-Sent Events
  POST /api/limpar                     {"sessao"} reinicia a conversa
  POST /api/avaliar                    {"id", "nota": 1|-1, "correcao"?, "sessao"}
  POST /api/ensinar                    {"fato", "sessao"?}
  GET  /api/estado
  GET  /api/meus-dados?sessao=…        exporta tudo que está guardado da sessão (LGPD)
  POST /api/meus-dados/apagar          {"sessao"} apaga tudo da sessão (LGPD)
Rotas do administrador
  GET  /api/memorias · DELETE /api/memorias/{id}
  GET  /api/fila · POST /api/fila/revisar {"tipo", "id", "aprovar"}
  GET  /api/filtro · PUT /api/filtro {"regras"}
  POST /api/dormir · POST /api/reverter {"versao"} · GET /api/versoes
  GET  /api/biblioteca · POST /api/biblioteca (envio de arquivo) · DELETE /api/biblioteca/{id}
"""
from __future__ import annotations

import hmac
import json
import os
import threading
from pathlib import Path

from fastapi import Depends, FastAPI, File, Header, HTTPException, UploadFile
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, StreamingResponse
from pydantic import BaseModel, Field

from .biblioteca import FORMATOS
from .cerebro import Charloles

WEB = Path(__file__).parent / "web" / "index.html"
TAMANHO_MAXIMO = 50 * 1024 * 1024  # 50 MB por arquivo


class Pergunta(BaseModel):
    mensagem: str = Field(min_length=1, max_length=4000)
    sessao: str = Field(default="padrao", max_length=200)


class Sessao(BaseModel):
    sessao: str = Field(min_length=1, max_length=200)


class Avaliacao(BaseModel):
    id: int
    nota: int = Field(ge=-1, le=1)
    correcao: str | None = Field(default=None, max_length=4000)
    sessao: str | None = None


class Fato(BaseModel):
    fato: str = Field(min_length=1, max_length=2000)
    sessao: str | None = Field(default=None, max_length=200)


class Revisao(BaseModel):
    tipo: str = Field(pattern="^(fato|correcao|aprovacao)$")
    id: int
    aprovar: bool


class Regras(BaseModel):
    regras: str = Field(max_length=200_000)


class Versao(BaseModel):
    versao: str


class Sono(BaseModel):
    passos: int | None = Field(default=None, ge=1, le=100_000)


def _igual(a: str | None, b: str | None) -> bool:
    return bool(a and b) and hmac.compare_digest(a.encode(), b.encode())


def criar_app(pasta: str = "cerebro") -> FastAPI:
    app = FastAPI(title="Charloles IA", version="1.1.0")
    ia = Charloles(pasta)
    trava = threading.Lock()  # um pensamento por vez: o modelo não é thread-safe
    chave_admin = os.environ.get("CHARLOLES_CHAVE_ADMIN")
    chave_usuario = os.environ.get("CHARLOLES_CHAVE")

    def papel(authorization: str | None = Header(default=None)) -> str:
        token = (authorization or "").removeprefix("Bearer ").strip()
        if not chave_admin and not chave_usuario:
            return "admin"
        if _igual(token, chave_admin):
            return "admin"
        if _igual(token, chave_usuario):
            return "usuario" if chave_admin else "admin"
        raise HTTPException(401, "Chave inválida")

    def so_admin(p: str = Depends(papel)) -> str:
        if p != "admin":
            raise HTTPException(403, "Só o administrador pode fazer isso")
        return p

    admin = [Depends(so_admin)]

    # --------------------------------------------------------------- páginas
    @app.get("/", response_class=HTMLResponse)
    def inicio():
        return WEB.read_text(encoding="utf-8")

    @app.get("/manifest.json")
    def manifesto():
        return JSONResponse({
            "name": "Charloles IA", "short_name": "Charloles", "start_url": "/",
            "display": "standalone", "background_color": "#f6f5f2", "theme_color": "#0f766e",
            "icons": [
                {"src": "/icone.svg", "sizes": "any", "type": "image/svg+xml"},
                {"src": "/icone.png", "sizes": "512x512", "type": "image/png"},
            ],
        })

    @app.get("/icone.svg")
    def icone_svg():
        return FileResponse(WEB.parent / "icone.svg", media_type="image/svg+xml")

    @app.get("/icone.png")
    def icone_png():
        return FileResponse(WEB.parent / "icone.png", media_type="image/png")

    # ------------------------------------------------------------- de todos
    @app.get("/api/papel")
    def meu_papel(p: str = Depends(papel)):
        return {"papel": p}

    @app.post("/api/conversar")
    def conversar(q: Pergunta, p: str = Depends(papel)):
        with trava:
            return ia.responder(q.mensagem, q.sessao, admin=p == "admin")

    @app.post("/api/conversar/stream")
    def conversar_stream(q: Pergunta, p: str = Depends(papel)):
        def eventos():
            with trava:
                for ev in ia.responder_stream(q.mensagem, q.sessao, admin=p == "admin"):
                    yield f"data: {json.dumps(ev, ensure_ascii=False)}\n\n"
        return StreamingResponse(eventos(), media_type="text/event-stream")

    @app.post("/api/limpar")
    def limpar(s: Sessao, p: str = Depends(papel)):
        ia.limpar_sessao(s.sessao)
        return {"ok": True}

    @app.post("/api/avaliar")
    def avaliar(a: Avaliacao, p: str = Depends(papel)):
        if p != "admin":
            # usuário comum só avalia as respostas da própria conversa
            dono = ia.memoria.db.execute("SELECT sessao FROM interacoes WHERE id = ?", (a.id,)).fetchone()
            if not dono or not a.sessao or dono[0] != a.sessao:
                raise HTTPException(404, "Interação não encontrada")
        try:
            ok = ia.avaliar(a.id, a.nota, a.correcao, admin=p == "admin")
        except ValueError as e:
            raise HTTPException(422, str(e))
        if not ok:
            raise HTTPException(404, "Interação não encontrada")
        return {"ok": True, "aguardando_aprovacao": p != "admin" and (a.nota > 0 or bool(a.correcao))}

    @app.post("/api/ensinar")
    def ensinar(f: Fato, p: str = Depends(papel)):
        try:
            id_ = ia.ensinar(f.fato, admin=p == "admin", sessao=f.sessao)
        except ValueError as e:
            raise HTTPException(422, str(e))
        return {"id": id_, "aguardando_aprovacao": p != "admin"}

    @app.get("/api/estado")
    def estado(p: str = Depends(papel)):
        e = ia.estado()
        if p == "admin":
            return e
        return {k: e[k] for k in ("versao", "parametros", "dispositivo")}

    @app.get("/api/meus-dados")
    def meus_dados(sessao: str, p: str = Depends(papel)):
        return ia.exportar_dados(sessao)

    @app.post("/api/meus-dados/apagar")
    def apagar_meus_dados(s: Sessao, p: str = Depends(papel)):
        return ia.apagar_dados(s.sessao)

    # -------------------------------------------------------- administrador
    @app.get("/api/memorias", dependencies=admin)
    def memorias(limite: int = 100):
        return ia.memoria.listar_memorias(limite)

    @app.delete("/api/memorias/{id_memoria}", dependencies=admin)
    def esquecer(id_memoria: int):
        ia.memoria.esquecer(id_memoria)
        return {"ok": True}

    @app.get("/api/fila", dependencies=admin)
    def fila():
        return ia.fila()

    @app.post("/api/fila/revisar", dependencies=admin)
    def revisar(r: Revisao):
        if not ia.revisar(r.tipo, r.id, r.aprovar):
            raise HTTPException(404, "Item não está na fila")
        return {"ok": True}

    @app.get("/api/filtro", dependencies=admin)
    def ver_filtro():
        return {"regras": ia.filtro.texto(), "total": len(ia.filtro.regras)}

    @app.put("/api/filtro", dependencies=admin)
    def salvar_filtro(r: Regras):
        return {"total": ia.filtro.salvar(r.regras)}

    @app.post("/api/dormir", dependencies=admin)
    def dormir(s: Sono | None = None):
        with trava:
            return ia.dormir(passos=s.passos if s else None, log=lambda *_: None)

    @app.post("/api/reverter", dependencies=admin)
    def reverter(v: Versao):
        with trava:
            try:
                ia.reverter(v.versao)
            except FileNotFoundError as e:
                raise HTTPException(404, str(e))
        return ia.estado()

    @app.get("/api/versoes", dependencies=admin)
    def versoes():
        return ia.memoria.historico_versoes()

    @app.get("/api/biblioteca", dependencies=admin)
    def biblioteca():
        return {"documentos": ia.biblioteca.listar(), "totais": ia.biblioteca.estatisticas()}

    @app.post("/api/biblioteca", dependencies=admin)
    def adicionar_livro(arquivo: UploadFile = File(...)):
        nome = Path(arquivo.filename or "documento").name  # nunca confia no caminho enviado
        if Path(nome).suffix.lower() not in FORMATOS:
            raise HTTPException(422, f"Formato não suportado. Use: {', '.join(sorted(FORMATOS))}")
        conteudo = arquivo.file.read(TAMANHO_MAXIMO + 1)
        if len(conteudo) > TAMANHO_MAXIMO:
            raise HTTPException(413, "Arquivo maior que 50 MB")
        pasta_arquivos = Path(pasta) / "biblioteca"
        pasta_arquivos.mkdir(exist_ok=True)
        destino = pasta_arquivos / nome
        destino.write_bytes(conteudo)
        try:
            return ia.biblioteca.adicionar(destino)
        except (ValueError, RuntimeError) as e:
            destino.unlink(missing_ok=True)
            raise HTTPException(422, str(e))
        except Exception:
            destino.unlink(missing_ok=True)
            raise HTTPException(422, "Não consegui ler esse arquivo. Ele pode estar danificado ou protegido.")

    @app.delete("/api/biblioteca/{doc_id}", dependencies=admin)
    def remover_livro(doc_id: int):
        if not ia.biblioteca.remover(doc_id):
            raise HTTPException(404, "Documento não encontrado")
        return {"ok": True}

    return app
