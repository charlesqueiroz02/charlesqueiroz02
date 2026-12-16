"""O cérebro da Charloles: um transformer decodificador escrito do zero em PyTorch.

Mesma família de arquitetura dos LLMs atuais (Llama, Qwen, Mistral):
- RMSNorm antes de cada bloco (pré-normalização)
- RoPE (embeddings posicionais rotativos)
- Atenção com Grouped-Query Attention (GQA) e FlashAttention via SDPA
- FFN SwiGLU
- Pesos de embedding e de saída compartilhados
- Cache de chave/valor para gerar texto rápido
"""
from __future__ import annotations

import math

import torch
import torch.nn as nn
import torch.nn.functional as F

from .config import ConfigGeracao, ConfigModelo


class RMSNorm(nn.Module):
    def __init__(self, dim: int, eps: float = 1e-6) -> None:
        super().__init__()
        self.eps = eps
        self.peso = nn.Parameter(torch.ones(dim))

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        norm = x.float() * torch.rsqrt(x.float().pow(2).mean(-1, keepdim=True) + self.eps)
        return norm.type_as(x) * self.peso


def frequencias_rope(dim_cabeca: int, contexto: int, base: float) -> tuple[torch.Tensor, torch.Tensor]:
    inv = 1.0 / (base ** (torch.arange(0, dim_cabeca, 2).float() / dim_cabeca))
    t = torch.arange(contexto).float()
    ang = torch.outer(t, inv)  # (T, D/2)
    return ang.cos(), ang.sin()


def aplicar_rope(x: torch.Tensor, cos: torch.Tensor, sin: torch.Tensor) -> torch.Tensor:
    # x: (B, H, T, D); cos/sin: (T, D/2)
    x1, x2 = x[..., 0::2], x[..., 1::2]
    cos, sin = cos[None, None], sin[None, None]
    rot = torch.stack((x1 * cos - x2 * sin, x1 * sin + x2 * cos), dim=-1)
    return rot.flatten(-2).type_as(x)


class Atencao(nn.Module):
    def __init__(self, cfg: ConfigModelo) -> None:
        super().__init__()
        assert cfg.dim % cfg.cabecas == 0, "dim precisa ser divisível por cabecas"
        assert cfg.cabecas % cfg.cabecas_kv == 0, "cabecas precisa ser múltiplo de cabecas_kv"
        self.h = cfg.cabecas
        self.h_kv = cfg.cabecas_kv
        self.d = cfg.dim // cfg.cabecas
        self.q = nn.Linear(cfg.dim, self.h * self.d, bias=False)
        self.k = nn.Linear(cfg.dim, self.h_kv * self.d, bias=False)
        self.v = nn.Linear(cfg.dim, self.h_kv * self.d, bias=False)
        self.o = nn.Linear(self.h * self.d, cfg.dim, bias=False)
        self.dropout = cfg.dropout

    def forward(self, x, cos, sin, cache=None):
        B, T, _ = x.shape
        q = self.q(x).view(B, T, self.h, self.d).transpose(1, 2)
        k = self.k(x).view(B, T, self.h_kv, self.d).transpose(1, 2)
        v = self.v(x).view(B, T, self.h_kv, self.d).transpose(1, 2)
        q, k = aplicar_rope(q, cos, sin), aplicar_rope(k, cos, sin)

        if cache is not None:
            if cache.get("k") is not None:
                k = torch.cat([cache["k"], k], dim=2)
                v = torch.cat([cache["v"], v], dim=2)
            cache["k"], cache["v"] = k, v

        rep = self.h // self.h_kv
        if rep > 1:
            k = k.repeat_interleave(rep, dim=1)
            v = v.repeat_interleave(rep, dim=1)

        # Com cache e T==1 o token novo vê tudo que veio antes: sem máscara.
        causal = cache is None or T > 1
        if cache is not None and T > 1 and k.shape[2] != T:
            # prefill parcial com cache já preenchido: máscara explícita
            S = k.shape[2]
            mask = torch.ones(T, S, dtype=torch.bool, device=x.device).tril(diagonal=S - T)
            y = F.scaled_dot_product_attention(q, k, v, attn_mask=mask)
        else:
            y = F.scaled_dot_product_attention(
                q, k, v, is_causal=causal,
                dropout_p=self.dropout if self.training else 0.0,
            )
        y = y.transpose(1, 2).contiguous().view(B, T, self.h * self.d)
        return self.o(y)


class SwiGLU(nn.Module):
    def __init__(self, cfg: ConfigModelo) -> None:
        super().__init__()
        oculto = int(cfg.mult_ffn * cfg.dim)
        oculto = 64 * ((oculto + 63) // 64)
        self.w1 = nn.Linear(cfg.dim, oculto, bias=False)
        self.w3 = nn.Linear(cfg.dim, oculto, bias=False)
        self.w2 = nn.Linear(oculto, cfg.dim, bias=False)
        self.drop = nn.Dropout(cfg.dropout)

    def forward(self, x):
        return self.drop(self.w2(F.silu(self.w1(x)) * self.w3(x)))


class Bloco(nn.Module):
    def __init__(self, cfg: ConfigModelo) -> None:
        super().__init__()
        self.n1 = RMSNorm(cfg.dim)
        self.att = Atencao(cfg)
        self.n2 = RMSNorm(cfg.dim)
        self.ffn = SwiGLU(cfg)

    def forward(self, x, cos, sin, cache=None):
        x = x + self.att(self.n1(x), cos, sin, cache)
        return x + self.ffn(self.n2(x))


class CharlolesGPT(nn.Module):
    def __init__(self, cfg: ConfigModelo) -> None:
        super().__init__()
        self.cfg = cfg
        self.emb = nn.Embedding(cfg.tamanho_vocab, cfg.dim)
        self.drop = nn.Dropout(cfg.dropout)
        self.blocos = nn.ModuleList([Bloco(cfg) for _ in range(cfg.camadas)])
        self.norm = RMSNorm(cfg.dim)
        self.saida = nn.Linear(cfg.dim, cfg.tamanho_vocab, bias=False)
        self.saida.weight = self.emb.weight  # pesos compartilhados

        cos, sin = frequencias_rope(cfg.dim // cfg.cabecas, cfg.contexto * 2, cfg.rope_base)
        self.register_buffer("rope_cos", cos, persistent=False)
        self.register_buffer("rope_sin", sin, persistent=False)

        self.apply(self._iniciar)
        # escala menor nas projeções residuais (GPT-2) estabiliza redes profundas
        for nome, p in self.named_parameters():
            if nome.endswith("o.weight") or nome.endswith("w2.weight"):
                nn.init.normal_(p, mean=0.0, std=0.02 / math.sqrt(2 * cfg.camadas))

    @staticmethod
    def _iniciar(m: nn.Module) -> None:
        if isinstance(m, nn.Linear):
            nn.init.normal_(m.weight, mean=0.0, std=0.02)
            if m.bias is not None:
                nn.init.zeros_(m.bias)
        elif isinstance(m, nn.Embedding):
            nn.init.normal_(m.weight, mean=0.0, std=0.02)

    def num_parametros(self) -> int:
        return sum(p.numel() for p in self.parameters())

    def forward(self, ids, alvos=None, caches=None, inicio: int = 0):
        B, T = ids.shape
        cos = self.rope_cos[inicio:inicio + T]
        sin = self.rope_sin[inicio:inicio + T]
        x = self.drop(self.emb(ids))
        for i, bloco in enumerate(self.blocos):
            x = bloco(x, cos, sin, caches[i] if caches is not None else None)
        x = self.norm(x)
        if alvos is None:
            return self.saida(x[:, -1:, :]), None
        logits = self.saida(x)
        perda = F.cross_entropy(
            logits.view(-1, logits.size(-1)), alvos.view(-1), ignore_index=-100
        )
        return logits, perda

    def otimizador(self, lr: float, peso_decay: float, betas=(0.9, 0.95)):
        decai = [p for p in self.parameters() if p.requires_grad and p.dim() >= 2]
        nao_decai = [p for p in self.parameters() if p.requires_grad and p.dim() < 2]
        grupos = [
            {"params": decai, "weight_decay": peso_decay},
            {"params": nao_decai, "weight_decay": 0.0},
        ]
        fused = torch.cuda.is_available()
        return torch.optim.AdamW(grupos, lr=lr, betas=betas, fused=fused)

    @torch.no_grad()
    def gerar(self, ids: list[int], cfg: ConfigGeracao, parar_em: set[int] | None = None):
        """Gera token a token (com KV-cache). É um gerador: produz um id por vez."""
        self.eval()
        dev = self.emb.weight.device
        maximo = self.cfg.contexto
        ids = ids[-(maximo - 1):]
        caches = [dict() for _ in self.blocos]
        x = torch.tensor([ids], dtype=torch.long, device=dev)
        logits, _ = self(x, caches=caches, inicio=0)
        pos = len(ids)
        vistos = list(ids)
        for _ in range(cfg.max_tokens):
            prox = amostrar(logits[0, -1], vistos, cfg)
            if parar_em and prox in parar_em:
                return
            yield prox
            vistos.append(prox)
            if pos >= maximo:  # janela cheia: recomeça o cache com a janela deslizante
                janela = vistos[-(maximo // 2):]
                caches = [dict() for _ in self.blocos]
                logits, _ = self(torch.tensor([janela], device=dev), caches=caches, inicio=0)
                pos = len(janela)
                continue
            logits, _ = self(torch.tensor([[prox]], device=dev), caches=caches, inicio=pos)
            pos += 1


def amostrar(logits: torch.Tensor, vistos: list[int], cfg: ConfigGeracao) -> int:
    logits = logits.float().clone()
    if cfg.penalidade_repeticao != 1.0 and vistos:
        idx = torch.tensor(sorted(set(vistos[-256:])), device=logits.device)
        v = logits[idx]
        logits[idx] = torch.where(v > 0, v / cfg.penalidade_repeticao, v * cfg.penalidade_repeticao)
    if cfg.temperatura <= 0:
        return int(logits.argmax())
    logits = logits / cfg.temperatura
    if cfg.top_k and cfg.top_k > 0:
        k = min(cfg.top_k, logits.size(-1))
        corte = torch.topk(logits, k).values[-1]
        logits[logits < corte] = -float("inf")
    probs = F.softmax(logits, dim=-1)
    if 0 < cfg.top_p < 1.0:
        ordenadas, idx = torch.sort(probs, descending=True)
        acumulada = ordenadas.cumsum(-1)
        remover = acumulada - ordenadas > cfg.top_p
        ordenadas[remover] = 0
        probs = torch.zeros_like(probs).scatter(0, idx, ordenadas)
        probs = probs / probs.sum()
    return int(torch.multinomial(probs, 1))
