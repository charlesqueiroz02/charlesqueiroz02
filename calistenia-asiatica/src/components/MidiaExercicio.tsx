import { useEffect, useRef } from 'react';
import { ANIMACOES } from '../data/animacoes';
import { MIDIAS } from '../lib/midias';
import type { Exercicio } from '../lib/tipos';
import { Boneco } from './Boneco';

/**
 * Mostra a demonstração de um exercício: vídeo → imagem → ilustração animada → emoji.
 * `mini` é para listas (imagem parada); `grande` para o player e a página do exercício.
 */
export function MidiaExercicio({
  ex,
  modo,
  pausado = false,
  className = '',
}: {
  ex: Exercicio;
  modo: 'mini' | 'grande';
  pausado?: boolean;
  className?: string;
}) {
  const m = MIDIAS[ex.id];
  const anim = ANIMACOES[ex.id];
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const v = video.current;
    if (!v) return;
    if (pausado) v.pause();
    else void v.play().catch(() => {});
  }, [pausado, m?.video]);

  const caixa = `h-full w-full ${className}`;
  if (m?.video && (modo === 'grande' || !m.imagem)) {
    return (
      <video
        ref={video}
        key={m.video}
        src={modo === 'mini' ? `${m.video}#t=0.5` : m.video}
        poster={m.imagem}
        className={`${caixa} object-cover`}
        autoPlay={modo === 'grande' && !pausado}
        muted
        loop
        playsInline
        preload={modo === 'mini' ? 'metadata' : 'auto'}
        aria-label={`Vídeo: ${ex.nome}`}
      />
    );
  }
  if (m?.imagem) return <img src={m.imagem} alt={ex.nome} className={`${caixa} object-cover`} loading="lazy" />;
  if (anim) return <Boneco anim={anim} animar={modo === 'grande' && !pausado} className={caixa} />;
  return (
    <span className={`flex items-center justify-center ${caixa} ${modo === 'grande' ? 'text-7xl' : 'text-2xl'}`} aria-hidden>
      {ex.emoji}
    </span>
  );
}

export function temDemonstracao(id: string) {
  return !!(MIDIAS[id] || ANIMACOES[id]);
}
