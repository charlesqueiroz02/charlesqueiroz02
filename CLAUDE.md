# Instruções para o Claude

## Modelos
- Sessão principal (advisor): Opus. Responsável pelo planejamento, pelas decisões e pela revisão final.
- Subagentes: sempre usar o modelo Haiku (`model: "haiku"`) ao delegar tarefas.
- Revisar o resultado dos subagentes antes de apresentá-lo ou de fazer commit.
