/**
 * Vídeos e imagens dos exercícios, encontrados automaticamente em src/midia/<id-do-exercicio>.<ext>.
 */
export interface MidiaArquivo {
  video?: string;
  imagem?: string;
}

const VIDEO = /\.(mp4|webm)$/i;
const IMAGEM = /\.(jpe?g|png|webp|gif|svg)$/i;

const arquivos = import.meta.glob('../midia/*.{mp4,webm,jpg,jpeg,png,webp,gif,svg}', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;

export const MIDIAS: Record<string, MidiaArquivo> = {};
for (const [caminho, url] of Object.entries(arquivos)) {
  const nome = caminho.split('/').pop()!;
  const id = nome.replace(/\.[^.]+$/, '');
  const m = (MIDIAS[id] ??= {});
  if (VIDEO.test(nome)) m.video = url;
  else if (IMAGEM.test(nome)) m.imagem = url;
}
