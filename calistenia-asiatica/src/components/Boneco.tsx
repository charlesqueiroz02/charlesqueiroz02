import { useEffect, useId, useRef } from 'react';
import { desenharPersonagem, novoEstado, passoEstado } from '../lib/anime';
import { esqueleto, poseEm, type Animacao } from '../lib/boneco';

/**
 * Personagem animada em estilo anime. Redesenha um <g> a cada quadro
 * (requestAnimationFrame), sem re-render do React.
 */
export function Boneco({ anim, animar = true, className = '' }: { anim: Animacao; animar?: boolean; className?: string }) {
  const g = useRef<SVGGElement>(null);
  const momento = useRef(anim.capa ?? 0);
  const filtro = `longe${useId().replace(/[^a-zA-Z0-9]/g, '')}`;

  useEffect(() => {
    const st = novoEstado();
    const reduzir = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const desenhar = (m: number, agora: number, dt: number) => {
      const pose = poseEm(anim, m);
      const e = esqueleto(pose, anim.vista);
      passoEstado(st, e, dt, agora);
      if (g.current) g.current.innerHTML = desenharPersonagem(e, pose, anim.vista, st, agora, filtro);
    };
    if (!animar || reduzir) {
      desenhar(animar ? momento.current : (anim.capa ?? 0), 0, 0);
      return;
    }
    let id = 0;
    let antes = performance.now();
    const passo = (agoraMs: number) => {
      const dt = Math.min(0.05, (agoraMs - antes) / 1000);
      antes = agoraMs;
      momento.current += dt / anim.duracao;
      desenhar(momento.current, agoraMs / 1000, dt);
      id = requestAnimationFrame(passo);
    };
    desenhar(momento.current, performance.now() / 1000, 0);
    id = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(id);
  }, [anim, animar, filtro]);

  return (
    <svg viewBox="-6 -14 212 214" className={className} role="img" aria-label="Demonstração do movimento">
      <defs>
        <filter id={filtro}>
          <feColorMatrix type="matrix" values="0.74 0 0 0 0  0 0.74 0 0 0  0 0 0.8 0 0  0 0 0 1 0" />
        </filter>
        <radialGradient id={`${filtro}sol`}>
          <stop offset="0" stopColor="#d8362c" stopOpacity=".16" />
          <stop offset="1" stopColor="#d8362c" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="100" cy="86" r="78" fill={`url(#${filtro}sol)`} />
      <line x1="22" x2="178" y1="192" y2="192" stroke="currentColor" strokeOpacity=".16" strokeWidth="2" strokeLinecap="round" />
      <g ref={g} />
    </svg>
  );
}
