import { Check, Maximize, RotateCw } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { suggestCorners, rotate90 } from '../lib/image';
import type { Point } from '../lib/perspective';
import { Button, TopBar } from './ui';

const CORNER_NAMES = ['superior esquerdo', 'superior direito', 'inferior direito', 'inferior esquerdo'];

interface Props {
  source: HTMLCanvasElement;
  onCancel: () => void;
  onDone: (canvas: HTMLCanvasElement, corners: Point[]) => void;
}

/** Ajuste dos 4 cantos do papel para endireitar a foto (correção de perspectiva). */
export default function CropEditor({ source, onCancel, onDone }: Props) {
  const [canvas, setCanvas] = useState(source);
  const [initial] = useState(() => suggestCorners(source));
  const [detected, setDetected] = useState(initial.detected);
  const [corners, setCorners] = useState<Point[]>(initial.corners);
  const [drag, setDrag] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const { width: w, height: h } = canvas;
  const url = useMemo(() => canvas.toDataURL('image/jpeg', 0.85), [canvas]);
  const r = Math.max(w, h) * 0.022;

  const toImage = (e: React.PointerEvent): Point | null => {
    const svg = svgRef.current;
    const ctm = svg?.getScreenCTM();
    if (!svg || !ctm) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
    return { x: Math.max(0, Math.min(w, p.x)), y: Math.max(0, Math.min(h, p.y)) };
  };

  const onDown = (e: React.PointerEvent) => {
    const p = toImage(e);
    if (!p) return;
    // pega o canto mais próximo do toque (alvo grande, fácil para dedos e mãos trêmulas)
    let best = 0;
    corners.forEach((c, i) => {
      if (Math.hypot(c.x - p.x, c.y - p.y) < Math.hypot(corners[best].x - p.x, corners[best].y - p.y)) best = i;
    });
    if (Math.hypot(corners[best].x - p.x, corners[best].y - p.y) > Math.max(w, h) * 0.25) return;
    (e.target as Element).setPointerCapture?.(e.pointerId);
    setDrag(best);
  };

  const onMove = (e: React.PointerEvent) => {
    if (drag === null) return;
    const p = toImage(e);
    if (p) setCorners((cs) => cs.map((c, i) => (i === drag ? p : c)));
  };

  const onKey = (i: number) => (e: React.KeyboardEvent) => {
    const step = Math.max(w, h) * (e.shiftKey ? 0.05 : 0.01);
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (!d) return;
    e.preventDefault();
    setCorners((cs) => cs.map((c, j) => (j === i ? { x: Math.max(0, Math.min(w, c.x + d[0])), y: Math.max(0, Math.min(h, c.y + d[1])) } : c)));
  };

  const rotate = () => {
    const c = rotate90(canvas);
    setCanvas(c);
    const s = suggestCorners(c);
    setCorners(s.corners);
    setDetected(s.detected);
  };

  const full = () =>
    setCorners([
      { x: 0, y: 0 },
      { x: w, y: 0 },
      { x: w, y: h },
      { x: 0, y: h },
    ]);

  const poly = corners.map((c) => `${c.x},${c.y}`).join(' ');

  return (
    <div className="flex min-h-dvh flex-col">
      <TopBar title="Ajuste o papel" onBack={onCancel} />
      <p className="mx-auto w-full max-w-2xl px-4 pt-3">
        {detected ? 'Encontrei o papel. ' : ''}
        {detected ? 'Se precisar, arraste' : 'Arraste'} os <strong>4 círculos</strong> até os cantos do papel. Assim a foto fica reta e a leitura melhora.
      </p>
      <div className="mx-auto flex w-full max-w-2xl flex-1 items-center justify-center p-3">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${w} ${h}`}
          className="max-h-[62dvh] w-full touch-none select-none rounded-xl bg-black"
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={() => setDrag(null)}
          onPointerCancel={() => setDrag(null)}
          role="group"
          aria-label="Foto do documento com os cantos ajustáveis"
        >
          <image href={url} width={w} height={h} />
          <path d={`M0 0H${w}V${h}H0Z M${poly.replace(/ /g, ' L')}Z`} fill="rgba(0,0,0,0.45)" fillRule="evenodd" />
          <polygon points={poly} fill="none" stroke="#ffe500" strokeWidth={r * 0.25} strokeLinejoin="round" />
          {corners.map((c, i) => (
            <g key={i}>
              <circle cx={c.x} cy={c.y} r={r * 2.2} fill="transparent" />
              <circle
                cx={c.x}
                cy={c.y}
                r={drag === i ? r * 1.3 : r}
                fill="rgba(255,229,0,0.35)"
                stroke="#ffe500"
                strokeWidth={r * 0.3}
                tabIndex={0}
                role="slider"
                aria-label={`Canto ${CORNER_NAMES[i]}. Use as setas para mover.`}
                aria-valuetext={`${Math.round((c.x / w) * 100)}% da largura, ${Math.round((c.y / h) * 100)}% da altura`}
                onKeyDown={onKey(i)}
              />
            </g>
          ))}
        </svg>
      </div>
      <div className="sticky bottom-0 border-t border-line bg-bg pb-[calc(env(safe-area-inset-bottom)+0.75rem)] pt-3">
        <div className="mx-auto grid max-w-2xl grid-cols-2 gap-2 px-4">
          <Button onClick={rotate} icon={<RotateCw aria-hidden className="h-6 w-6" />}>
            Girar
          </Button>
          <Button onClick={full} icon={<Maximize aria-hidden className="h-6 w-6" />}>
            Foto inteira
          </Button>
          <Button variant="primary" className="col-span-2 min-h-[3.75rem] text-xl" onClick={() => onDone(canvas, corners)} icon={<Check aria-hidden className="h-7 w-7" />}>
            Ler este documento
          </Button>
        </div>
      </div>
    </div>
  );
}
