"""Charloles IA: inteligência artificial própria, treinável e com aprendizado contínuo."""
from .cerebro import Charloles
from .config import Config, ConfigModelo
from .modelo import CharlolesGPT
from .tokenizador import Tokenizador

__all__ = ["Charloles", "Config", "ConfigModelo", "CharlolesGPT", "Tokenizador"]
__version__ = "1.0.0"
