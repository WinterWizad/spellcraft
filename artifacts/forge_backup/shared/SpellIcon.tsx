import { useEffect, useRef } from "react";
import { spellColors, type ForgedSpell } from "./forgedSpell";
import { buildDense, dotDistances, pointAtDist } from "./path";
import { drawElementHead, drawForgedPath, drawPresetShape } from "./spellLook";

type Props = {
  slot: number;
  forged: ForgedSpell | null;
  size?: number;
  className?: string;
};

function drawForgedIcon(ctx: CanvasRenderingContext2D, spell: ForgedSpell, size: number) {
  const dense = buildDense(spell.dots);
  if (dense.length < 2) return;
  const total = dense[dense.length - 1].dist;
  if (total < 1) return;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of dense) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }

  const pad = size * 0.24;
  const w = Math.max(1, maxX - minX);
  const h = Math.max(1, maxY - minY);
  const scale = Math.min((size - pad * 2) / w, (size - pad * 2) / h);
  const ox = (size - w * scale) / 2 - minX * scale;
  const oy = (size - h * scale) / 2 - minY * scale;

  const pts = dense.map((p) => ({ ...p, x: p.x * scale + ox, y: p.y * scale + oy }));
  const marks = dotDistances(spell.dots, dense);
  const nodes = marks.map((m) => {
    const at = pointAtDist(pts, m.dist * scale);
    const dot = spell.dots.find((d) => d.id === m.id);
    return { x: at.x, y: at.y, size: (dot?.size ?? 18) * scale, dist: m.dist * scale, event: m.event };
  });

  const { primary, secondary } = spellColors(spell);
  drawForgedPath(ctx, pts, nodes, total * scale, primary, secondary, true);

  const end = pts[pts.length - 1];
  const prev = pts[pts.length - 2];
  const angle = Math.atan2(end.y - prev.y, end.x - prev.x);
  drawElementHead(ctx, end.x, end.y, angle, Math.max(3, size * 0.14), spell.elements, 0, 1);
}

/**
 * A miniature of the real spell. Presets call the same `drawPresetShape` the
 * projectile uses; forged spells draw their authored path plus their element
 * head. Nothing here is a coloured dot standing in for the thing.
 */
export default function SpellIcon({ slot, forged, size = 40, className }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);

    if (forged) {
      drawForgedIcon(ctx, forged, size);
    } else {
      drawPresetShape(ctx, slot, size / 2, size / 2, size * 0.26, -Math.PI / 2, 0, 2);
    }
  }, [slot, forged, size]);

  return <canvas ref={ref} style={{ width: size, height: size }} className={className} aria-hidden="true" />;
}
