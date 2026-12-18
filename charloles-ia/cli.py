#!/usr/bin/env python3
"""Linha de comando da Charloles IA.

  python cli.py criar     [--textos dados/textos] [--conversas dados/conversas.jsonl] [--preset mini]
  python cli.py conversar
  python cli.py ensinar   "A capital do Brasil é Brasília."
  python cli.py dormir
  python cli.py estado
  python cli.py reverter  v0002
  python cli.py servir    [--porta 8000] [--celular]
  python cli.py fila | aprovar fato 3 | rejeitar correcao 7
  python cli.py biblioteca adicionar livro.pdf | listar | remover 2 | buscar "pergunta"
  python cli.py ler dados/livros/ [--biblioteca]
  python cli.py ampliar-contexto 1024
  python cli.py exportar-dados <sessao> | apagar-dados <sessao>
"""
from __future__ import annotations

import argparse
import json
import sys

from charloles.dados import ler_conversas, ler_textos


def cmd_criar(a):
    from charloles import Charloles

    textos = ler_textos(a.textos)
    conversas = ler_conversas(a.conversas)
    if not textos and not conversas:
        sys.exit(f"Nenhum dado encontrado em {a.textos} ou {a.conversas}")
    print(f"{len(textos)} arquivo(s) de texto, {len(conversas)} conversa(s) de exemplo")
    Charloles.criar(
        a.cerebro, textos, conversas, preset=a.preset, tamanho_vocab=a.vocab,
        passos_pretreino=a.passos, passos_chat=a.passos_chat, lote=a.lote, contexto=a.contexto,
    )


def cmd_conversar(a):
    from charloles import Charloles

    ia = Charloles(a.cerebro)
    print(f"Charloles IA (versão {ia.versao}). Comandos: /bom, /ruim, /corrigir <texto>, "
          "/ensinar <fato>, /dormir, /limpar, /sair\n")
    ultimo = None
    while True:
        try:
            msg = input("você › ").strip()
        except (EOFError, KeyboardInterrupt):
            print()
            break
        if not msg:
            continue
        if msg == "/sair":
            break
        if msg == "/limpar":
            ia.limpar_sessao()
            print("(conversa reiniciada)")
            continue
        if msg in ("/bom", "/ruim") and ultimo:
            ia.avaliar(ultimo, 1 if msg == "/bom" else -1)
            print("(obrigada pelo retorno)")
            continue
        if msg.startswith("/corrigir ") and ultimo:
            ia.avaliar(ultimo, 1, msg[len("/corrigir "):].strip())
            print("(correção guardada; vou aprender quando dormir)")
            continue
        if msg.startswith("/ensinar "):
            ia.ensinar(msg[len("/ensinar "):].strip())
            print("(guardado na memória)")
            continue
        if msg == "/dormir":
            print(json.dumps(ia.dormir(), ensure_ascii=False, indent=2))
            continue
        print("charloles › ", end="", flush=True)
        for ev in ia.responder_stream(msg):
            if ev.get("fim"):
                ultimo = ev["id"]
            elif "substituir" in ev:
                print(f"\n  (checagem de fidelidade) {ev['substituir']}", end="")
            else:
                print(ev["texto"], end="", flush=True)
        print()


def cmd_ensinar(a):
    from charloles import Charloles

    ia = Charloles(a.cerebro)
    try:
        print("guardado" if ia.ensinar(a.fato) else "já sabia disso")
    except ValueError as e:
        sys.exit(str(e))


def cmd_ler(a):
    from charloles import Charloles

    ia = Charloles(a.cerebro)
    textos = []
    for caminho in a.caminhos:
        textos += ler_textos(caminho, log=print)
    if not textos:
        sys.exit("Nenhum texto encontrado (formatos: .txt, .md, .pdf, .docx).")
    try:
        r = ia.ler(textos, passos=a.passos, tolerancia=a.tolerancia)
    except ValueError as e:
        sys.exit(str(e))
    print(json.dumps(r, ensure_ascii=False, indent=2))
    if a.biblioteca:
        for caminho in a.caminhos:
            _adicionar_na_biblioteca(ia.biblioteca, caminho)


def _n(x: int) -> str:
    """Número com ponto de milhar, como no Brasil: 12.345"""
    return f"{x:,}".replace(",", ".")


def _adicionar_na_biblioteca(bib, caminho):
    from pathlib import Path

    from charloles.biblioteca import FORMATOS

    p = Path(caminho)
    arquivos = [p] if p.is_file() else sorted(x for x in p.rglob("*") if x.suffix.lower() in FORMATOS)
    for arq in arquivos:
        try:
            d = bib.adicionar(arq)
            print(f"📚 [{d['id']}] {d['titulo']}: {d['trechos']} trecho(s), {_n(d['palavras'])} palavras")
        except (ValueError, RuntimeError) as e:
            print(f"⚠️  {arq.name}: {e}")


def cmd_biblioteca(a):
    from charloles.biblioteca import Biblioteca

    bib = Biblioteca(f"{a.cerebro}/biblioteca.db")
    if a.acao == "adicionar":
        for caminho in a.args:
            _adicionar_na_biblioteca(bib, caminho)
    elif a.acao == "listar":
        docs = bib.listar()
        for d in docs:
            print(f"[{d['id']}] {d['titulo']} — {d['trechos']} trecho(s), {_n(d['palavras'])} palavras")
        e = bib.estatisticas()
        print(f"\n{e['documentos']} documento(s), {_n(e['palavras'])} palavras" if docs
              else "Biblioteca vazia. Adicione com: python cli.py biblioteca adicionar livro.pdf")
    elif a.acao == "remover":
        for id_ in a.args:
            print(("removido " if bib.remover(int(id_)) else "não encontrado ") + id_)
    elif a.acao == "buscar":
        pergunta = " ".join(a.args)
        for t in bib.frases_relevantes(pergunta, n_frases=5):
            print(f"{t.citacao()}: {t.texto}")


def cmd_ampliar_contexto(a):
    from charloles import Charloles

    ia = Charloles(a.cerebro)
    try:
        r = ia.ampliar_contexto(a.tamanho, passos=a.passos)
    except ValueError as e:
        sys.exit(str(e))
    print(json.dumps(r, ensure_ascii=False, indent=2))
    print(f"Contexto atual: {ia.cfg.modelo.contexto} tokens")


def cmd_fila(a):
    from charloles import Charloles

    itens = Charloles(a.cerebro).fila()
    if not itens:
        print("Nada aguardando aprovação.")
    for i in itens:
        extra = f"  (pergunta: {i['pergunta']})" if i.get("pergunta") else ""
        print(f"[{i['tipo']} {i['id']}] {i['texto']}{extra}")
    if itens:
        print("\nAprovar: python cli.py aprovar <tipo> <id>   Rejeitar: python cli.py rejeitar <tipo> <id>")


def cmd_revisar(a):
    from charloles import Charloles

    ok = Charloles(a.cerebro).revisar(a.tipo, a.id, a.aprovar)
    print(("aprovado" if a.aprovar else "rejeitado") if ok else "item não está na fila")


def cmd_exportar_dados(a):
    from charloles import Charloles

    print(json.dumps(Charloles(a.cerebro).exportar_dados(a.sessao), ensure_ascii=False, indent=2))


def cmd_apagar_dados(a):
    from charloles import Charloles

    print(json.dumps(Charloles(a.cerebro).apagar_dados(a.sessao), ensure_ascii=False, indent=2))


def cmd_dormir(a):
    from charloles import Charloles

    ia = Charloles(a.cerebro)
    print(json.dumps(ia.dormir(passos=a.passos), ensure_ascii=False, indent=2))


def cmd_estado(a):
    from charloles import Charloles

    print(json.dumps(Charloles(a.cerebro).estado(), ensure_ascii=False, indent=2))


def cmd_reverter(a):
    from charloles import Charloles

    ia = Charloles(a.cerebro)
    ia.reverter(a.versao)
    print(f"Restaurada a versão {a.versao}")


def ip_local() -> str:
    """Endereço deste computador na rede Wi-Fi (o que o celular deve acessar)."""
    import socket

    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("10.255.255.255", 1))  # não envia nada: só descobre a interface de saída
        return s.getsockname()[0]
    except OSError:
        return "127.0.0.1"
    finally:
        s.close()


def cmd_servir(a):
    import os

    import uvicorn

    from charloles.servidor import criar_app

    host = "0.0.0.0" if a.celular else a.host
    app = criar_app(a.cerebro)
    chave = os.environ.get("CHARLOLES_CHAVE")
    chave_admin = os.environ.get("CHARLOLES_CHAVE_ADMIN")
    if a.celular:
        endereco = f"http://{ip_local()}:{a.porta}/"
        print("\n" + "=" * 64)
        print("  No celular (mesmo Wi-Fi), abra:")
        if chave_admin:
            print(f"  Administrador: {endereco}?chave={chave_admin}")
        if chave:
            print(f"  Usuários:      {endereco}?chave={chave}")
        if not chave and not chave_admin:
            print(f"  {endereco}")
            print("\n  Atenção: sem chave, qualquer pessoa no seu Wi-Fi tem acesso total.")
            print("  Defina CHARLOLES_CHAVE_ADMIN e CHARLOLES_CHAVE (veja o README).")
        elif chave and not chave_admin:
            print("\n  Só CHARLOLES_CHAVE definida: quem tem essa chave é administrador.")
            print("  Para separar, defina também CHARLOLES_CHAVE_ADMIN.")
        print("=" * 64 + "\n")
    uvicorn.run(app, host=host, port=a.porta)


def main():
    p = argparse.ArgumentParser(description="Charloles IA")
    p.add_argument("--cerebro", default="cerebro", help="pasta do cérebro (padrão: cerebro)")
    sub = p.add_subparsers(dest="cmd", required=True)

    c = sub.add_parser("criar", help="treina um cérebro novo do zero")
    c.add_argument("--textos", default="dados/textos")
    c.add_argument("--conversas", default="dados/conversas.jsonl")
    c.add_argument("--preset", default="mini", choices=["mini", "pequeno", "medio", "grande"])
    c.add_argument("--vocab", type=int, default=4096)
    c.add_argument("--passos", type=int, default=1500, help="passos de pré-treino")
    c.add_argument("--passos-chat", type=int, default=500)
    c.add_argument("--lote", type=int, default=16)
    c.add_argument("--contexto", type=int, default=None,
                   help="memória de curto prazo em tokens (padrão: a do preset, ex.: mini=256)")
    c.set_defaults(f=cmd_criar)

    le = sub.add_parser("ler", help="continua o pré-treino com livros/textos novos")
    le.add_argument("caminhos", nargs="+", help="arquivos ou pastas (.txt, .md, .pdf, .docx)")
    le.add_argument("--passos", type=int, default=None, help="padrão: calculado pelo tamanho do texto")
    le.add_argument("--tolerancia", type=float, default=None,
                    help="piora aceita no conhecimento antigo (padrão 0.10 = 10%%)")
    le.add_argument("--biblioteca", action="store_true", help="também guarda os arquivos na biblioteca")
    le.set_defaults(f=cmd_ler)

    b = sub.add_parser("biblioteca", help="livros e documentos para consulta (sem treino)")
    b.add_argument("acao", choices=["adicionar", "listar", "remover", "buscar"])
    b.add_argument("args", nargs="*", help="arquivos/pastas, ids ou a pergunta")
    b.set_defaults(f=cmd_biblioteca)

    am = sub.add_parser("ampliar-contexto", help="aumenta a memória de curto prazo")
    am.add_argument("tamanho", type=int, help="novo contexto em tokens, ex.: 512, 1024, 2048")
    am.add_argument("--passos", type=int, default=None, help="padrão: calculado pelo tamanho do corpus")
    am.set_defaults(f=cmd_ampliar_contexto)

    sub.add_parser("conversar", help="conversa no terminal").set_defaults(f=cmd_conversar)

    e = sub.add_parser("ensinar", help="guarda um fato na memória")
    e.add_argument("fato")
    e.set_defaults(f=cmd_ensinar)

    d = sub.add_parser("dormir", help="consolida o aprendizado nos pesos")
    d.add_argument("--passos", type=int, default=None)
    d.set_defaults(f=cmd_dormir)

    sub.add_parser("estado", help="mostra o estado do cérebro").set_defaults(f=cmd_estado)

    sub.add_parser("fila", help="mostra o que espera aprovação").set_defaults(f=cmd_fila)
    for nome, aprovar in (("aprovar", True), ("rejeitar", False)):
        r = sub.add_parser(nome, help=f"{nome} um item da fila")
        r.add_argument("tipo", choices=["fato", "correcao", "aprovacao"])
        r.add_argument("id", type=int)
        r.set_defaults(f=cmd_revisar, aprovar=aprovar)

    x = sub.add_parser("exportar-dados", help="mostra tudo guardado de uma sessão (LGPD)")
    x.add_argument("sessao")
    x.set_defaults(f=cmd_exportar_dados)
    x = sub.add_parser("apagar-dados", help="apaga tudo de uma sessão (LGPD)")
    x.add_argument("sessao")
    x.set_defaults(f=cmd_apagar_dados)

    r = sub.add_parser("reverter", help="restaura uma versão anterior")
    r.add_argument("versao")
    r.set_defaults(f=cmd_reverter)

    s = sub.add_parser("servir", help="sobe a API e a interface web")
    s.add_argument("--host", default="127.0.0.1")
    s.add_argument("--porta", type=int, default=8000)
    s.add_argument("--celular", action="store_true",
                   help="libera o acesso pelos aparelhos do mesmo Wi-Fi e mostra o endereço")
    s.set_defaults(f=cmd_servir)

    a = p.parse_args()
    a.f(a)


if __name__ == "__main__":
    main()
