import { useEffect, useRef } from 'react';
import { CHAO, esqueleto, MEDIDAS, poseEm, type Animacao, type Lado } from '../lib/boneco';

function caminho(l: Lado) {
  const f = (p: [number, number]) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`;
  return `M${f(l.ombro)}L${f(l.cotovelo)}L${f(l.mao)}M${f(l.quadril)}L${f(l.joelho)}L${f(l.tornozelo)}L${f(l.ponta)}`;
}

/** Desenha o bonequinho e anima com requestAnimationFrame (sem re-render do React a cada quadro). */
export function Boneco({ anim, animar = true, className = '' }: { anim: Animacao; animar?: boolean; className?: string }) {
  const tras = useRef<SVGPathElement>(null);
  const frente = useRef<SVGPathElement>(null);
  const tronco = useRef<SVGPathElement>(null);
  const cabeca = useRef<SVGCircleElement>(null);
  const momento = useRef(anim.capa ?? 0);

  useEffect(() => {
    const reduzir = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const desenhar = (m: number) => {
      const e = esqueleto(poseEm(anim, m), anim.vista);
      const f = (p: [number, number]) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`;
      tras.current?.setAttribute('d', caminho(e.E));
      frente.current?.setAttribute('d', caminho(e.D));
      const ombrosQuadril =
        anim.vista === 'frente'
          ? `M${f(e.E.ombro)}L${f(e.D.ombro)}M${f(e.E.quadril)}L${f(e.D.quadril)}`
          : '';
      tronco.current?.setAttribute('d', `M${f(e.ombros)}L${f(e.quadril)}${ombrosQuadril}`);
      cabeca.current?.setAttribute('cx', e.cabeca[0].toFixed(1));
      cabeca.current?.setAttribute('cy', e.cabeca[1].toFixed(1));
    };
    if (!animar || reduzir) {
      desenhar(animar ? momento.current : (anim.capa ?? 0));
      return;
    }
    let id = 0;
    let antes = performance.now();
    const passo = (agora: number) => {
      momento.current += (agora - antes) / 1000 / anim.duracao;
      antes = agora;
      desenhar(momento.current);
      id = requestAnimationFrame(passo);
    };
    desenhar(momento.current);
    id = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(id);
  }, [anim, animar]);

  const ladoView = anim.vista === 'lado';
  return (
    <svg viewBox="-6 -10 212 212" className={className} role="img" aria-label="Demonstração do movimento">
      <line x1="30" x2="170" y1={CHAO} y2={CHAO} stroke="currentColor" strokeOpacity=".18" strokeWidth="3" strokeLinecap="round" />
      <g fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
        <path ref={tras} strokeWidth="7" strokeOpacity={ladoView ? 0.38 : 1} />
        <path ref={tronco} strokeWidth="8" />
        <path ref={frente} strokeWidth="7" stroke={ladoView ? 'var(--vermelho)' : 'currentColor'} />
      </g>
      <circle ref={cabeca} r={MEDIDAS.cabeca} fill="currentColor" />
    </svg>
  );
}
