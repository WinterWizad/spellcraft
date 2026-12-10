/**
 * Shared spell-path maths.
 *
 * The forge draws a spell as a handful of dots; battle has to replay that exact
 * curve. Keeping the sampling here means the two screens can never disagree
 * about what a spell's path is.
 */

export type DotEvent = "none" | "split" | "mine" | "burst";

export type ForgeDot = {
  id: number;
  x: number;
  y: number;
  size: number;
  event: DotEvent;
};

export type DensePt = {
  x: number;
  y: number;
  size: number;
  seg: number;
  dist: number;
};

export function catmullVal(p0: number, p1: number, p2: number, p3: number, t: number) {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

/** Sample a dot chain into a dense polyline with accumulated distance. */
export function buildDense(dots: ForgeDot[]): DensePt[] {
  if (!dots.length) return [];
  if (dots.length === 1) {
    return [{ x: dots[0].x, y: dots[0].y, size: dots[0].size, seg: 0, dist: 0 }];
  }

  // Straight check: how far do the middle dots stray from the first->last line?
  const sx = dots[0].x;
  const sy = dots[0].y;
  const ex = dots[dots.length - 1].x;
  const ey = dots[dots.length - 1].y;
  const len = Math.hypot(ex - sx, ey - sy) || 1;
  let maxDev = 0;
  for (const d of dots) {
    const t = Math.max(0, Math.min(1, ((d.x - sx) * (ex - sx) + (d.y - sy) * (ey - sy)) / (len * len)));
    const px = sx + (ex - sx) * t;
    const py = sy + (ey - sy) * t;
    maxDev = Math.max(maxDev, Math.hypot(d.x - px, d.y - py));
  }
  const snapped = maxDev < 14 && len > 40;

  const pts: { x: number; y: number; size: number; seg: number }[] = [];
  if (snapped) {
    // Project every dot onto the straight line, then walk it linearly.
    const proj = dots.map((d) => {
      const t = Math.max(0, Math.min(1, ((d.x - sx) * (ex - sx) + (d.y - sy) * (ey - sy)) / (len * len)));
      return { x: sx + (ex - sx) * t, y: sy + (ey - sy) * t, size: d.size };
    });
    for (let s = 0; s < proj.length - 1; s++) {
      for (let j = 0; j < 20; j++) {
        const f = j / 20;
        pts.push({
          x: proj[s].x + (proj[s + 1].x - proj[s].x) * f,
          y: proj[s].y + (proj[s + 1].y - proj[s].y) * f,
          size: proj[s].size + (proj[s + 1].size - proj[s].size) * f,
          seg: s,
        });
      }
    }
    pts.push({
      x: proj[proj.length - 1].x,
      y: proj[proj.length - 1].y,
      size: proj[proj.length - 1].size,
      seg: proj.length - 2,
    });
  } else {
    for (let s = 0; s < dots.length - 1; s++) {
      const p0 = dots[Math.max(0, s - 1)];
      const p1 = dots[s];
      const p2 = dots[s + 1];
      const p3 = dots[Math.min(dots.length - 1, s + 2)];
      for (let j = 0; j < 16; j++) {
        const f = j / 16;
        pts.push({
          x: catmullVal(p0.x, p1.x, p2.x, p3.x, f),
          y: catmullVal(p0.y, p1.y, p2.y, p3.y, f),
          size: catmullVal(p0.size, p1.size, p2.size, p3.size, f),
          seg: s,
        });
      }
    }
    pts.push({
      x: dots[dots.length - 1].x,
      y: dots[dots.length - 1].y,
      size: dots[dots.length - 1].size,
      seg: dots.length - 2,
    });
  }

  let cum = 0;
  const out: DensePt[] = [];
  pts.forEach((p, i) => {
    if (i > 0) cum += Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y);
    out.push({ ...p, dist: cum });
  });
  return out;
}

/** Point on the sampled path at a given arc distance. */
export function pointAtDist(dense: DensePt[], dist: number): DensePt {
  if (!dense.length) return { x: 0, y: 0, size: 18, seg: 0, dist: 0 };
  if (dist <= 0) return dense[0];
  if (dist >= dense[dense.length - 1].dist) return dense[dense.length - 1];
  for (let i = 1; i < dense.length; i++) {
    if (dense[i].dist >= dist) {
      const a = dense[i - 1];
      const b = dense[i];
      const f = (dist - a.dist) / Math.max(0.001, b.dist - a.dist);
      return {
        x: a.x + (b.x - a.x) * f,
        y: a.y + (b.y - a.y) * f,
        size: a.size + (b.size - a.size) * f,
        seg: a.seg,
        dist,
      };
    }
  }
  return dense[dense.length - 1];
}

/** Arc distance of the path point closest to each authored dot. */
export function dotDistances(dots: ForgeDot[], dense: DensePt[]): { id: number; dist: number; event: DotEvent }[] {
  return dots.map((dot) => {
    let best = 0;
    let bestD = Infinity;
    for (const p of dense) {
      const d = Math.hypot(p.x - dot.x, p.y - dot.y);
      if (d < bestD) {
        bestD = d;
        best = p.dist;
      }
    }
    return { id: dot.id, dist: best, event: dot.event };
  });
}
