# Vídeos e imagens dos exercícios

Coloque aqui um arquivo com o **mesmo nome do id do exercício** (veja `src/data/exercicios.ts`).
O app encontra o arquivo sozinho no próximo build, sem mexer em código.

| Arquivo                 | Onde aparece                                                    |
|-------------------------|-----------------------------------------------------------------|
| `shuai-shou.mp4`        | vídeo em repetição, sem som (player e página do exercício)      |
| `shuai-shou.jpg`        | capa do vídeo e miniatura nas listas (ou imagem, se não houver vídeo) |

Formatos: vídeo `.mp4` ou `.webm`; imagem `.jpg`, `.png`, `.webp`, `.gif` ou `.svg`.

Prioridade: vídeo → imagem → ilustração animada (`src/data/animacoes.ts`) → emoji.

Dicas para gravar: celular na vertical, fundo liso, corpo inteiro no quadro, 4 a 6 segundos do
movimento, sem som. Reduza cada vídeo para ~300–500 KB (por exemplo, 720 px de altura) para o app
continuar leve.
