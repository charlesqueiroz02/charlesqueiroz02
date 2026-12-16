"""API HTTP + interface web da Charloles (FastAPI).

Rotas:
  GET  /                 interface de chat
  POST /api/conversar    {"mensagem", "sessao"} → resposta completa
  POST /api/conversar/stream  idem, em Server-Sent Events (texto chegando aos poucos)
  POST /api/avaliar      {"id", "nota": 1|-1, "correcao"?}
  POST /api/ensinar      {"fato"}
  GET  /api/memorias     lista o que ela lembra
  DELETE /api/memorias/{id}
  POST /api/dormir       consolida o aprendizado nos pesos (regeneração)
  POST /api/reverter     {"versao": "v0003"}
  GET  /api/estado
Se a variável CHARLOLES_CHAVE existir, todas as rotas /api exigem o cabeçalho
`Authorization: Bearer <chave>`.
"""
from __future__ import annotations

import json
import os
import threading
from pathlib import Path

from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, StreamingResponse
from pydantic import BaseModel, Field

from .cerebro import Charloles

WEB = Path(__file__).parent / "web" / "index.html"


class Pergunta(BaseModel):
    mensagem: str = Field(min_length=1, max_length=4000)
    sessao: str = "padrao"


class Avaliacao(BaseModel):
    id: int
    nota: int = Field(ge=-1, le=1)
    correcao: str | None = None


class Fato(BaseModel):
    fato: str = Field(min_length=1, max_length=2000)


class Versao(BaseModel):
    versao: str


class Sono(BaseModel):
    passos: int | None = Field(default=None, ge=1, le=100_000)


def criar_app(pasta: str = "cerebro") -> FastAPI:
    app = FastAPI(title="Charloles IA", version="1.0.0")
    ia = Charloles(pasta)
    trava = threading.Lock()  # um pensamento por vez: o modelo não é thread-safe
    chave = os.environ.get("CHARLOLES_CHAVE")

    def autenticar(authorization: str | None = Header(default=None)):
        if chave and authorization != f"Bearer {chave}":
            raise HTTPException(401, "Chave inválida")

    api = [Depends(autenticar)]

    @app.get("/", response_class=HTMLResponse)
    def inicio():
        return WEB.read_text(encoding="utf-8")

    # Arquivos para instalar como app na tela inicial do celular (PWA)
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

    @app.post("/api/conversar", dependencies=api)
    def conversar(p: Pergunta):
        with trava:
            return ia.responder(p.mensagem, p.sessao)

    @app.post("/api/conversar/stream", dependencies=api)
    def conversar_stream(p: Pergunta):
        def eventos():
            with trava:
                for ev in ia.responder_stream(p.mensagem, p.sessao):
                    yield f"data: {json.dumps(ev, ensure_ascii=False)}\n\n"
        return StreamingResponse(eventos(), media_type="text/event-stream")

    @app.post("/api/limpar", dependencies=api)
    def limpar(p: Pergunta):
        ia.limpar_sessao(p.sessao)
        return {"ok": True}

    @app.post("/api/avaliar", dependencies=api)
    def avaliar(a: Avaliacao):
        if not ia.avaliar(a.id, a.nota, a.correcao):
            raise HTTPException(404, "Interação não encontrada")
        return {"ok": True}

    @app.post("/api/ensinar", dependencies=api)
    def ensinar(f: Fato):
        return {"id": ia.ensinar(f.fato)}

    @app.get("/api/memorias", dependencies=api)
    def memorias(limite: int = 100):
        return ia.memoria.listar_memorias(limite)

    @app.delete("/api/memorias/{id_memoria}", dependencies=api)
    def esquecer(id_memoria: int):
        ia.memoria.esquecer(id_memoria)
        return {"ok": True}

    @app.post("/api/dormir", dependencies=api)
    def dormir(s: Sono | None = None):
        with trava:
            return ia.dormir(passos=s.passos if s else None, log=lambda *_: None)

    @app.post("/api/reverter", dependencies=api)
    def reverter(v: Versao):
        with trava:
            try:
                ia.reverter(v.versao)
            except FileNotFoundError as e:
                raise HTTPException(404, str(e))
        return ia.estado()

    @app.get("/api/estado", dependencies=api)
    def estado():
        return ia.estado()

    @app.get("/api/versoes", dependencies=api)
    def versoes():
        return ia.memoria.historico_versoes()

    return app
