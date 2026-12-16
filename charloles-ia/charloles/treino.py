"""Laço de treino: pré-treino (textos) e ajuste de chat (conversas).

Boas práticas incluídas: AdamW com weight decay seletivo, warmup + cosseno,
corte de gradiente, acumulação, precisão mista em GPU (bf16), torch.compile
opcional e checkpoints com a configuração embutida.
"""
from __future__ import annotations

import contextlib
import math
import time
from pathlib import Path
from typing import Callable

import torch

from .config import Config
from .modelo import CharlolesGPT


def dispositivo_padrao() -> str:
    if torch.cuda.is_available():
        return "cuda"
    if getattr(torch.backends, "mps", None) and torch.backends.mps.is_available():
        return "mps"
    return "cpu"


def contexto_autocast(dispositivo: str):
    if dispositivo == "cuda":
        dtype = torch.bfloat16 if torch.cuda.is_bf16_supported() else torch.float16
        return torch.autocast("cuda", dtype=dtype)
    return contextlib.nullcontext()


def lr_cosseno(passo: int, total: int, lr: float, lr_min: float, aquecimento: int) -> float:
    if passo < aquecimento:
        return lr * (passo + 1) / max(1, aquecimento)
    if passo >= total:
        return lr_min
    progresso = (passo - aquecimento) / max(1, total - aquecimento)
    return lr_min + 0.5 * (lr - lr_min) * (1 + math.cos(math.pi * progresso))


@torch.no_grad()
def avaliar(modelo: CharlolesGPT, obter_lote: Callable, passos: int, dispositivo: str) -> float:
    modelo.eval()
    perdas = []
    for _ in range(passos):
        x, y = obter_lote()
        with contexto_autocast(dispositivo):
            _, perda = modelo(x, y)
        perdas.append(perda.item())
    modelo.train()
    return sum(perdas) / len(perdas)


def treinar(
    modelo: CharlolesGPT,
    cfg: Config,
    lote_treino: Callable[[], tuple],
    lote_validacao: Callable[[], tuple] | None,
    dispositivo: str,
    passos: int | None = None,
    lr: float | None = None,
    lr_min: float | None = None,
    aquecimento: int | None = None,
    salvar_em: Path | None = None,
    salvar_extra: dict | None = None,
    log: Callable[[str], None] = print,
) -> dict:
    t = cfg.treino
    passos = passos if passos is not None else t.passos
    lr = lr if lr is not None else t.lr
    lr_min = lr_min if lr_min is not None else t.lr_min
    aquecimento = aquecimento if aquecimento is not None else t.aquecimento

    torch.manual_seed(t.semente)
    modelo.to(dispositivo).train()
    opt = modelo.otimizador(lr, t.peso_decay)
    usar_scaler = dispositivo == "cuda" and not torch.cuda.is_bf16_supported()
    scaler = torch.amp.GradScaler("cuda", enabled=usar_scaler)

    historico = {"treino": [], "validacao": []}
    melhor = float("inf")
    inicio = time.time()
    for passo in range(passos):
        for g in opt.param_groups:
            g["lr"] = lr_cosseno(passo, passos, lr, lr_min, aquecimento)

        perda_acum = 0.0
        for _ in range(t.acumular):
            x, y = lote_treino()
            with contexto_autocast(dispositivo):
                _, perda = modelo(x, y)
                perda = perda / t.acumular
            scaler.scale(perda).backward()
            perda_acum += perda.item()
        scaler.unscale_(opt)
        torch.nn.utils.clip_grad_norm_(modelo.parameters(), t.clip)
        scaler.step(opt)
        scaler.update()
        opt.zero_grad(set_to_none=True)
        historico["treino"].append(perda_acum)

        ultimo = passo == passos - 1
        if passo % max(1, passos // 50) == 0 or ultimo:
            dt = time.time() - inicio
            log(f"passo {passo:5d}/{passos} | perda {perda_acum:.4f} | "
                f"lr {opt.param_groups[0]['lr']:.2e} | {dt:.0f}s")
        if lote_validacao and (passo % t.avaliar_cada == 0 or ultimo) and passo > 0:
            pv = avaliar(modelo, lote_validacao, t.passos_avaliacao, dispositivo)
            historico["validacao"].append((passo, pv))
            log(f"  validação: {pv:.4f} (perplexidade {math.exp(min(pv, 20)):.1f})")
            if salvar_em and pv < melhor:
                melhor = pv
                salvar_checkpoint(modelo, cfg, salvar_em, extra=salvar_extra)
    if salvar_em and not historico["validacao"]:
        salvar_checkpoint(modelo, cfg, salvar_em, extra=salvar_extra)
    return historico


def salvar_checkpoint(modelo: CharlolesGPT, cfg: Config, caminho: Path, extra: dict | None = None) -> None:
    caminho = Path(caminho)
    caminho.parent.mkdir(parents=True, exist_ok=True)
    tmp = caminho.with_suffix(".tmp")
    torch.save({"modelo": modelo.state_dict(), "config": cfg.to_dict(), **(extra or {})}, tmp)
    tmp.replace(caminho)  # escrita atômica: nunca deixa um checkpoint pela metade


def carregar_checkpoint(caminho: Path, dispositivo: str = "cpu") -> tuple[CharlolesGPT, Config, dict]:
    dados = torch.load(caminho, map_location=dispositivo, weights_only=False)
    cfg = Config.from_dict(dados["config"])
    modelo = CharlolesGPT(cfg.modelo)
    modelo.load_state_dict(dados["modelo"])
    modelo.to(dispositivo)
    extra = {k: v for k, v in dados.items() if k not in {"modelo", "config"}}
    return modelo, cfg, extra
