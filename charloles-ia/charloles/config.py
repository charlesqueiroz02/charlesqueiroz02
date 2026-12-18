"""Configurações da Charloles IA.

Tudo que define o tamanho do cérebro, o treino e o aprendizado contínuo fica aqui,
para que um mesmo checkpoint carregue sempre com a configuração com que foi treinado.
"""
from __future__ import annotations

from dataclasses import asdict, dataclass, field


@dataclass
class ConfigModelo:
    """Arquitetura do transformer (estilo GPT moderno: RMSNorm, RoPE, SwiGLU, GQA)."""

    tamanho_vocab: int = 8192
    contexto: int = 512          # tokens que o modelo enxerga de uma vez
    dim: int = 384               # largura do modelo
    camadas: int = 6
    cabecas: int = 6             # cabeças de atenção (queries)
    cabecas_kv: int = 2          # cabeças de chave/valor (GQA: menos memória na geração)
    mult_ffn: float = 8 / 3      # SwiGLU usa ~8/3 * dim
    dropout: float = 0.0
    rope_base: float = 10000.0

    @classmethod
    def preset(cls, nome: str, tamanho_vocab: int = 8192) -> "ConfigModelo":
        """Tamanhos prontos. 'mini' treina em CPU; 'medio'/'grande' pedem GPU."""
        presets = {
            "mini": dict(contexto=256, dim=192, camadas=4, cabecas=6, cabecas_kv=2),
            "pequeno": dict(contexto=512, dim=384, camadas=6, cabecas=6, cabecas_kv=2),
            "medio": dict(contexto=1024, dim=768, camadas=12, cabecas=12, cabecas_kv=4),
            "grande": dict(contexto=2048, dim=1024, camadas=24, cabecas=16, cabecas_kv=4),
        }
        if nome not in presets:
            raise ValueError(f"Preset desconhecido: {nome}. Use: {', '.join(presets)}")
        return cls(tamanho_vocab=tamanho_vocab, **presets[nome])


@dataclass
class ConfigTreino:
    passos: int = 2000
    lote: int = 16
    acumular: int = 1            # acumulação de gradiente (lote efetivo = lote * acumular)
    lr: float = 6e-4
    lr_min: float = 6e-5
    aquecimento: int = 100       # passos de warmup
    peso_decay: float = 0.1
    clip: float = 1.0
    avaliar_cada: int = 200
    passos_avaliacao: int = 20
    semente: int = 1337


@dataclass
class ConfigAprendizado:
    """Aprendizado contínuo ("regenerativo")."""

    passos_consolidacao: int = 200
    lr_consolidacao: float = 1e-4
    proporcao_replay: float = 0.5    # metade dos lotes revisita o conhecimento antigo
    tolerancia_piora: float = 0.05   # aceita até 5% de piora na avaliação antiga
    min_exemplos: int = 1            # mínimo de exemplos novos para consolidar
    memorias_no_contexto: int = 3    # quantas memórias recuperadas entram no prompt
    trechos_no_contexto: int = 2     # quantas frases da biblioteca entram no prompt
    versoes_guardadas: int = 5
    verificar_fidelidade: bool = True  # evita contradizer uma memória relevante


@dataclass
class ConfigGeracao:
    max_tokens: int = 200
    temperatura: float = 0.8
    top_k: int = 50
    top_p: float = 0.95
    penalidade_repeticao: float = 1.1


@dataclass
class Config:
    modelo: ConfigModelo = field(default_factory=ConfigModelo)
    treino: ConfigTreino = field(default_factory=ConfigTreino)
    aprendizado: ConfigAprendizado = field(default_factory=ConfigAprendizado)
    geracao: ConfigGeracao = field(default_factory=ConfigGeracao)

    def to_dict(self) -> dict:
        return asdict(self)

    @classmethod
    def from_dict(cls, d: dict) -> "Config":
        return cls(
            modelo=ConfigModelo(**d.get("modelo", {})),
            treino=ConfigTreino(**d.get("treino", {})),
            aprendizado=ConfigAprendizado(**d.get("aprendizado", {})),
            geracao=ConfigGeracao(**d.get("geracao", {})),
        )
