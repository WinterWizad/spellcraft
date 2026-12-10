import React, { useEffect, useMemo, useRef, useState } from 'react';

type ElId = 'Fire' | 'Water' | 'Earth' | 'Air' | 'Lightning';
type DotEvent = 'none' | 'split' | 'mine' | 'burst';
type Dot = { id: number; x: number; y: number; size: number; event: DotEvent };
type Particle = { x: number; y: number; vx: number; vy: number; life: number; max: number; color: string; r: number; kind: string };
type FloatText = { x: number; y: number; text: string; life: number; color: string; size: number };
type CastProj = { id: number; dist: number; mode: 'fly' | 'homing' | 'done'; offsetX: number; kind: 'main' | 'child'; homingT: number; hx: number; hy: number; done: boolean; triggered: number[] };
type Impact = { el: ElId; x: number; y: number; start: number; bolts: { x: number; y: number }[][] };

const ELEMENTS: { id: ElId; color: string; emoji: string }[] = [
  { id: 'Fire', color: '#ff6b35', emoji: '🔥' },
  { id: 'Water', color: '#3b82f6', emoji: '💧' },
  { id: 'Earth', color: '#a16207', emoji: '🪨' },
  { id: 'Air', color: '#67e8f9', emoji: '🌪' },
  { id: 'Lightning', color: '#facc15', emoji: '⚡' },
];
const elColor = (id: ElId) => ELEMENTS.find(e => e.id === id)?.color || '#a855f7';
const CW = 760, CH = 520, OX = 380, OY = 486, DX = 380, DY = 172;
const EVENT_ICON: Record<DotEvent, string> = { none: '○', split: '✦', mine: '💣', burst: '💥' };
const NEXT_EVENT: Record<DotEvent, DotEvent> = { none: 'split', split: 'mine', mine: 'burst', burst: 'none' };

type DensePt = { x: number; y: number; size: number; seg: number; dist: number };

function catmullVal(p0: number, p1: number, p2: number, p3: number, t: number) {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}
function buildDense(dots: Dot[]): DensePt[] {
  if (!dots.length) return [];
  if (dots.length === 1) return [{ x: dots[0].x, y: dots[0].y, size: dots[0].size, seg: 0, dist: 0 }];
  // straight check: max distance of middle dots to line first->last
  const sx = dots[0].x, sy = dots[0].y, ex = dots[dots.length - 1].x, ey = dots[dots.length - 1].y;
  const len = Math.hypot(ex - sx, ey - sy) || 1;
  let maxDev = 0;
  dots.forEach(d => {
    const t = Math.max(0, Math.min(1, ((d.x - sx) * (ex - sx) + (d.y - sy) * (ey - sy)) / (len * len)));
    const px = sx + (ex - sx) * t, py = sy + (ey - sy) * t;
    maxDev = Math.max(maxDev, Math.hypot(d.x - px, d.y - py));
  });
  const snapped = maxDev < 14 && len > 40;
  let pts: { x: number; y: number; size: number; seg: number }[] = [];
  if (snapped) {
    // project dots onto straight line, then sample linearly between projected dots
    const proj = dots.map(d => {
      const t = Math.max(0, Math.min(1, ((d.x - sx) * (ex - sx) + (d.y - sy) * (ey - sy)) / (len * len)));
      return { x: sx + (ex - sx) * t, y: sy + (ey - sy) * t, size: d.size };
    });
    for (let s = 0; s < proj.length - 1; s++) {
      for (let j = 0; j < 20; j++) {
        const f = j / 20;
        pts.push({ x: proj[s].x + (proj[s + 1].x - proj[s].x) * f, y: proj[s].y + (proj[s + 1].y - proj[s].y) * f, size: proj[s].size + (proj[s + 1].size - proj[s].size) * f, seg: s });
      }
    }
    pts.push({ x: proj[proj.length - 1].x, y: proj[proj.length - 1].y, size: proj[proj.length - 1].size, seg: proj.length - 2 });
  } else {
    for (let s = 0; s < dots.length - 1; s++) {
      const p0 = dots[Math.max(0, s - 1)], p1 = dots[s], p2 = dots[s + 1], p3 = dots[Math.min(dots.length - 1, s + 2)];
      for (let j = 0; j < 16; j++) {
        const f = j / 16;
        pts.push({ x: catmullVal(p0.x, p1.x, p2.x, p3.x, f), y: catmullVal(p0.y, p1.y, p2.y, p3.y, f), size: catmullVal(p0.size, p1.size, p2.size, p3.size, f), seg: s });
      }
    }
    pts.push({ x: dots[dots.length - 1].x, y: dots[dots.length - 1].y, size: dots[dots.length - 1].size, seg: dots.length - 2 });
  }
  let cum = 0;
  const out: DensePt[] = [];
  pts.forEach((p, i) => {
    if (i > 0) cum += Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y);
    out.push({ ...p, dist: cum });
  });
  return out;
}
function pointAtDist(dense: DensePt[], dist: number): DensePt {
  if (!dense.length) return { x: OX, y: OY, size: 18, seg: 0, dist: 0 };
  if (dist <= 0) return dense[0];
  if (dist >= dense[dense.length - 1].dist) return dense[dense.length - 1];
  for (let i = 1; i < dense.length; i++) {
    if (dense[i].dist >= dist) {
      const a = dense[i - 1], b = dense[i];
      const f = (dist - a.dist) / Math.max(0.001, b.dist - a.dist);
      return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, size: a.size + (b.size - a.size) * f, seg: a.seg, dist };
    }
  }
  return dense[dense.length - 1];
}
function makeExample(): Dot[] {
  return [
    { id: 1, x: 380, y: 486, size: 12, event: 'none' },
    { id: 2, x: 312, y: 340, size: 18, event: 'split' },
    { id: 3, x: 410, y: 220, size: 32, event: 'burst' },
  ];
}

export default function App() {
  const [elements, setElements] = useState<ElId[]>(['Fire', 'Earth']);
  const [dots, setDots] = useState<Dot[]>(() => makeExample());
  const [selectedId, setSelectedId] = useState<number | null>(3);
  const [hoverId, setHoverId] = useState<number | null>(null);
  const [castLog, setCastLog] = useState<number[]>([]);
  const [, force] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dotsRef = useRef<Dot[]>(makeExample());
  const elementsRef = useRef<ElId[]>(['Fire', 'Earth']);
  const selectedRef = useRef<number | null>(3);
  const dotIdRef = useRef(10);
  const dragRef = useRef<{ type: 'move' | 'resize'; id: number; startX: number; startY: number; startSize: number; moved: boolean } | null>(null);
  const downEmptyRef = useRef<{ x: number; y: number } | null>(null);
  const pendingRef = useRef<{ x: number; y: number; timer: ReturnType<typeof setTimeout> } | null>(null);
  const previewRef = useRef<{ start: number; duration: number; playing: boolean } | null>(null);
  const particlesRef = useRef<Particle[]>([]);
  const floatsRef = useRef<FloatText[]>([]);
  const impactsRef = useRef<Impact[]>([]);
  const dummyRef = useRef({ hp: 100, max: 100, flash: 0, shake: 0, lastHit: 0, offX: 0, offY: 0, slowUntil: 0, stunUntil: 0 });
  const castRef = useRef<{ active: boolean; projs: CastProj[]; total: number; stats: { damage: number }; minePause: number; minePos: { x: number; y: number } | null; dense: DensePt[]; dotDists: { id: number; dist: number; dot: Dot }[] }>({ active: false, projs: [], total: 0, stats: { damage: 0 }, minePause: 0, minePos: null, dense: [], dotDists: [] });
  const projIdRef = useRef(20);
  const totalFloatRef = useRef<{ text: string; life: number } | null>(null);
  const burnRef = useRef<{ ticks: number; next: number } | null>(null);

  useEffect(() => { elementsRef.current = elements; }, [elements]);
  useEffect(() => { selectedRef.current = selectedId; }, [selectedId]);

  const stats = useMemo(() => {
    let total = 0;
    for (let i = 0; i < dots.length - 1; i++) {
      const a = dots[i], b = dots[i + 1];
      const spacing = Math.hypot(b.x - a.x, b.y - a.y);
      const avg = (a.size + b.size) / 2;
      total += avg * spacing;
    }
    let damage = Math.max(8, Math.round(total / 100));
    const factor = elements.reduce((s, e) => s + (e === 'Air' ? 0.7 : e === 'Earth' ? 1.15 : e === 'Lightning' ? 1.05 : e === 'Water' ? 0.9 : 1.0), 0) / Math.max(1, elements.length);
    damage = Math.max(8, Math.round(damage * factor));
    const mana = Math.round(damage * 0.7);
    const cooldown = Math.round((mana / 20) * 10) / 10;
    return { damage, mana, cooldown };
  }, [dots, elements]);
  const statsRef = useRef(stats);
  useEffect(() => { statsRef.current = stats; }, [stats]);

  const updateDots = (next: Dot[]) => { dotsRef.current = next; setDots(next); };
  const canvasPos = (canvas: HTMLCanvasElement, e: React.MouseEvent) => { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left) * CW / r.width, y: (e.clientY - r.top) * CH / r.height }; };
  const clampDot = (x: number, y: number) => ({ x: Math.max(12, Math.min(CW - 12, x)), y: Math.max(12, Math.min(CH - 12, y)) });

  function addDotAt(x: number, y: number) {
    if (dotsRef.current.length >= 5) return;
    const cl = clampDot(x, y);
    const id = dotIdRef.current++;
    const next = [...dotsRef.current, { id, x: cl.x, y: cl.y, size: 18, event: 'none' as DotEvent }];
    updateDots(next); setSelectedId(id);
  }
  function insertDotAt(x: number, y: number, size: number, seg: number) {
    if (dotsRef.current.length >= 5) return;
    const cl = clampDot(x, y);
    const id = dotIdRef.current++;
    const next = [...dotsRef.current];
    next.splice(seg + 1, 0, { id, x: cl.x, y: cl.y, size: Math.max(8, Math.min(48, Math.round(size))), event: 'none' as DotEvent });
    updateDots(next); setSelectedId(id);
  }
  function deleteDot(id: number) {
    if (dotsRef.current.length <= 1) return;
    const next = dotsRef.current.filter(d => d.id !== id);
    updateDots(next);
    if (selectedRef.current === id) { setSelectedId(null); }
  }
  function cycleDot(id: number) {
    const next = dotsRef.current.map(d => d.id === id ? { ...d, event: NEXT_EVENT[d.event] } : d);
    updateDots(next);
  }

  useEffect(() => {
    let raf = 0; let last = performance.now();
    const draw = () => {
      const c = canvasRef.current; if (!c) { raf = requestAnimationFrame(draw); return; }
      const ctx = c.getContext('2d'); if (!ctx) return;
      const now = performance.now(); const dt = Math.min(0.05, (now - last) / 1000); last = now;
      const dots = dotsRef.current;
      const dense = buildDense(dots);
      const totalLen = dense.length ? dense[dense.length - 1].dist : 0;
      const cols = elementsRef.current.map(elColor);

      // preview position
      let orbPos: { x: number; y: number; size: number } | null = null;
      if (previewRef.current?.playing) {
        const elapsed = (now - previewRef.current.start) / 1000;
        if (elapsed >= previewRef.current.duration) { previewRef.current.playing = false; }
        else {
          const dist = (elapsed / previewRef.current.duration) * totalLen;
          const p = pointAtDist(dense, dist);
          orbPos = { x: p.x, y: p.y, size: p.size };
        }
      }
      // trail particles at orb / first dot
      const emitAt = orbPos || (dots[0] ? { x: dots[0].x, y: dots[0].y, size: dots[0].size } : { x: OX, y: OY, size: 18 });
      elementsRef.current.forEach((el) => {
        if (el === 'Fire') {
          particlesRef.current.push({ x: emitAt.x + (Math.random() - 0.5) * 8, y: emitAt.y, vx: (Math.random() - 0.5) * 18, vy: -28 - Math.random() * 30, life: 0, max: 0.55, color: Math.random() > 0.5 ? '#ff6b35' : '#facc15', r: 1.5 + Math.random() * 2.5, kind: 'ember' });
          if (Math.random() < 0.4) particlesRef.current.push({ x: emitAt.x, y: emitAt.y, vx: (Math.random() - 0.5) * 10, vy: -12 - Math.random() * 12, life: 0, max: 0.9, color: '#9ca3af', r: 4 + Math.random() * 4, kind: 'smoke' });
        } else if (el === 'Water') {
          particlesRef.current.push({ x: emitAt.x + (Math.random() - 0.5) * 10, y: emitAt.y, vx: (Math.random() - 0.5) * 20, vy: 18 + Math.random() * 18, life: 0, max: 0.5, color: '#60a5fa', r: 1.5 + Math.random() * 2, kind: 'droplet' });
          if (Math.random() < 0.3) particlesRef.current.push({ x: emitAt.x, y: emitAt.y, vx: (Math.random() - 0.5) * 8, vy: 4, life: 0, max: 0.8, color: '#93c5fd', r: 5 + Math.random() * 4, kind: 'smoke' });
        } else if (el === 'Earth') {
          particlesRef.current.push({ x: emitAt.x + (Math.random() - 0.5) * 10, y: emitAt.y, vx: (Math.random() - 0.5) * 14, vy: 22 + Math.random() * 18, life: 0, max: 0.5, color: '#a16207', r: 1.5 + Math.random() * 2, kind: 'dust' });
          if (Math.random() < 0.25) particlesRef.current.push({ x: emitAt.x, y: emitAt.y, vx: (Math.random() - 0.5) * 30, vy: 8, life: 0, max: 0.4, color: '#78350f', r: 2 + Math.random() * 2, kind: 'dust' });
        } else if (el === 'Air') {
          const a = now / 180; particlesRef.current.push({ x: emitAt.x + Math.cos(a) * 10, y: emitAt.y + Math.sin(a) * 10, vx: Math.cos(a + 1.2) * 34, vy: Math.sin(a + 1.2) * 34, life: 0, max: 0.45, color: '#67e8f9', r: 1.5 + Math.random() * 1.5, kind: 'swirl' });
        } else {
          particlesRef.current.push({ x: emitAt.x + (Math.random() - 0.5) * 14, y: emitAt.y + (Math.random() - 0.5) * 14, vx: (Math.random() - 0.5) * 70, vy: (Math.random() - 0.5) * 70, life: 0, max: 0.28, color: '#facc15', r: 1 + Math.random() * 1.8, kind: 'spark' });
        }
      });
      particlesRef.current = particlesRef.current.filter(p => p.life < p.max); particlesRef.current.forEach(p => { p.life += dt; p.x += p.vx * dt; p.y += p.vy * dt; if (p.kind === 'ember') p.vy -= 18 * dt; });

      const dummy = dummyRef.current;
      dummy.flash = Math.max(0, dummy.flash - dt * 2.2); dummy.shake = Math.max(0, dummy.shake - dt * 2.5);
      dummy.offX *= (1 - dt * 4); dummy.offY *= (1 - dt * 4);
      if (dummy.hp < dummy.max && dummy.lastHit > 0 && now - dummy.lastHit > 2800) dummy.hp = dummy.max;
      if (totalFloatRef.current) { totalFloatRef.current.life += dt; if (totalFloatRef.current.life > 1.4) totalFloatRef.current = null; }
      if (burnRef.current && now >= burnRef.current.next) {
        burnRef.current.ticks -= 1; burnRef.current.next = now + 900;
        if (burnRef.current.ticks <= 0) burnRef.current = null;
        dummy.hp = Math.max(0, dummy.hp - 5); dummy.flash = 0.7; dummy.lastHit = now;
        floatsRef.current.push({ x: DX, y: DY - 42, text: '5', life: 0, color: '#ff6b35', size: 15 });
      }
      impactsRef.current = impactsRef.current.filter(im => now - im.start < 1400);

      const applyDamage = (dmg: number, atX: number, atY: number, big: boolean) => {
        if (dmg <= 0) return; dummy.hp = Math.max(0, dummy.hp - dmg); dummy.flash = 1; dummy.shake = 1; dummy.lastHit = now; castRef.current.total += dmg;
        floatsRef.current.push({ x: atX + (Math.random() - 0.5) * 18, y: atY - 38, text: `${dmg}`, life: 0, color: big ? '#d4af6a' : '#fde68a', size: big ? 26 : 17 });
        for (let i = 0; i < 10; i++) particlesRef.current.push({ x: atX, y: atY, vx: (Math.random() - 0.5) * 140, vy: (Math.random() - 0.5) * 140, life: 0, max: 0.5, color: '#facc15', r: 2, kind: 'spark' });
      };
      const makeBolts = (x: number, y: number) => {
        const bolts: { x: number; y: number }[][] = [];
        [-1, 1].forEach(dir => { const pts: { x: number; y: number }[] = [{ x, y }]; for (let i = 1; i <= 4; i++) pts.push({ x: x + dir * i * 18 + (Math.random() - 0.5) * 14, y: y + i * 14 + (Math.random() - 0.5) * 12 }); bolts.push(pts); });
        return bolts;
      };
      const triggerImpact = (el: ElId, x: number, y: number) => {
        impactsRef.current.push({ el, x, y, start: now, bolts: el === 'Lightning' ? makeBolts(x, y) : [] });
        if (el === 'Earth') { dummy.shake = 1.6; dummy.offX += 18; dummy.offY -= 12; }
        if (el === 'Air') { dummy.offX += 26; }
        if (el === 'Water') { dummy.slowUntil = now + 2000; }
        if (el === 'Lightning') { dummy.stunUntil = now + 1200; }
      };
      const explodeAt = (px: number, py: number, radius: number, dmg: number) => {
        elementsRef.current.forEach(el => triggerImpact(el, px, py));
        for (let i = 0; i < 30; i++) { const a = Math.random() * Math.PI * 2, sp = 60 + Math.random() * 160; particlesRef.current.push({ x: px, y: py, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0, max: 0.6, color: ['#ff6b35', '#facc15', '#67e8f9', '#fff'][i % 4], r: 2 + Math.random() * 2, kind: 'spark' }); }
        const d = Math.hypot(DX - px, DY - py);
        if (d < radius + 34) { const fall = 1 - (d / (radius + 34)) * 0.5; applyDamage(Math.max(6, Math.round(dmg * fall)), DX, DY, true); }
      };

      // ---------- CAST ----------
      const cast = castRef.current;
      if (cast.active) {
        if (cast.minePause > 0) {
          cast.minePause -= dt;
          if (cast.minePause <= 0 && cast.minePos) { const mp = cast.minePos; cast.minePos = null; explodeAt(mp.x, mp.y, 85, Math.round(cast.stats.damage * 0.9)); }
        } else {
          const newProjs: CastProj[] = [];
          const cDense = cast.dense.length ? cast.dense : dense;
          const cTotal = cDense.length ? cDense[cDense.length - 1].dist : totalLen;
          cast.projs.forEach(p => {
            if (p.mode === 'done') return;
            const prev = p.dist;
            // speed from current segment spacing: far apart = fast
            let segLen = 120;
            if (cast.dotDists.length >= 2) {
              for (let i = 0; i < cast.dotDists.length - 1; i++) {
                if (prev >= cast.dotDists[i].dist && prev < cast.dotDists[i + 1].dist) { segLen = Math.max(20, cast.dotDists[i + 1].dist - cast.dotDists[i].dist); break; }
              }
            }
            const speed = 180 + segLen * 0.8;
            p.dist += speed * dt;
            if (p.mode === 'fly') {
              cast.dotDists.forEach(dd => {
                if (p.triggered.includes(dd.id)) return;
                if (prev < dd.dist && p.dist >= dd.dist && p.kind === 'main') {
                  p.triggered.push(dd.id);
                  const pp = pointAtDist(cDense, dd.dist);
                  if (dd.dot.event === 'split') { for (let i = 0; i < 3; i++) newProjs.push({ id: projIdRef.current++, dist: p.dist, mode: 'fly', offsetX: (i - 1) * 32, kind: 'child', homingT: 0, hx: 0, hy: 0, done: false, triggered: [...p.triggered] }); }
                  else if (dd.dot.event === 'mine') { cast.minePause = 1.0; cast.minePos = { x: pp.x, y: pp.y }; p.dist = dd.dist; }
                  else if (dd.dot.event === 'burst') { explodeAt(pp.x, pp.y, 105, Math.round(cast.stats.damage * 0.9)); }
                }
              });
              if (p.dist >= cTotal && p.mode === 'fly') { p.mode = 'homing'; p.homingT = 0; const cp = pointAtDist(cDense, cTotal); p.hx = cp.x + (p.offsetX ? p.offsetX * 0.4 : 0); p.hy = cp.y; }
              if (p.mode === 'fly') {
                const cp = pointAtDist(cDense, Math.min(p.dist, cTotal)); const px = cp.x + (p.offsetX ? p.offsetX * 0.4 : 0); const py = cp.y;
                if (Math.hypot(DX - px, DY - py) < 34 + cp.size * 0.5) { p.mode = 'done'; if (p.kind === 'main') { elementsRef.current.forEach(el => triggerImpact(el, DX, DY)); applyDamage(cast.stats.damage, DX, DY, true); if (elementsRef.current.includes('Fire')) burnRef.current = { ticks: 2, next: now + 700 }; } else { applyDamage(Math.max(6, Math.round(cast.stats.damage * 0.35)), DX, DY, false); } }
              }
            } else if (p.mode === 'homing') {
              p.homingT += dt / 0.38;
              if (p.homingT >= 1) { p.mode = 'done'; elementsRef.current.forEach(el => triggerImpact(el, DX, DY)); if (p.kind === 'main') { applyDamage(cast.stats.damage, DX, DY, true); if (elementsRef.current.includes('Fire')) burnRef.current = { ticks: 2, next: now + 700 }; } else applyDamage(Math.max(6, Math.round(cast.stats.damage * 0.35)), DX, DY, false); }
            }
          });
          cast.projs = cast.projs.filter(p => p.mode !== 'done').concat(newProjs);
          if (cast.projs.length === 0) { cast.active = false; const total = cast.total; totalFloatRef.current = { text: `${total}`, life: 0 }; setCastLog(prev => [total, ...prev].slice(0, 3)); cast.total = 0; }
        }
      }
      particlesRef.current = particlesRef.current.filter(p => p.life < p.max);
      floatsRef.current = floatsRef.current.filter(f => f.life < 1); floatsRef.current.forEach(f => { f.life += dt; f.y -= 26 * dt; });

      // ---------- DRAW ----------
      ctx.clearRect(0, 0, CW, CH);
      const g = ctx.createLinearGradient(0, 0, 0, CH); g.addColorStop(0, '#0d0a1a'); g.addColorStop(1, '#1a1330'); ctx.fillStyle = g; ctx.fillRect(0, 0, CW, CH);
      const vg = ctx.createRadialGradient(CW / 2, CH / 2, 80, CW / 2, CH / 2, 520); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.55)'); ctx.fillStyle = vg; ctx.fillRect(0, 0, CW, CH);
      ctx.strokeStyle = 'rgba(212,175,106,.07)'; ctx.lineWidth = 1;
      for (let x = 0; x <= CW; x += 38) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, CH); ctx.stroke(); }
      for (let y = 0; y <= CH; y += 38) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(CH, y); ctx.stroke(); }
      ctx.save(); ctx.translate(380, 268); ctx.strokeStyle = 'rgba(212,175,106,.22)'; ctx.lineWidth = 1.5;
      [168, 138, 108].forEach(r => { ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke(); });
      ctx.fillStyle = 'rgba(212,175,106,.65)'; ctx.font = 'bold 13px Cinzel, serif'; ctx.textAlign = 'center';
      const runes = ['ᚠ', 'ᚢ', 'ᚦ', 'ᚨ', 'ᚱ', 'ᚲ', 'ᚷ', 'ᚹ', 'ᚺ', 'ᚾ', 'ᛁ', 'ᛃ'];
      runes.forEach((r, i) => { const a = i / runes.length * Math.PI * 2 - Math.PI / 2; ctx.fillText(r, Math.cos(a) * 153, Math.sin(a) * 153 + 4); });
      ctx.restore();
      // dotted gold path
      if (dense.length > 1) {
        ctx.beginPath(); dense.forEach((p, i) => { if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y); });
        ctx.strokeStyle = '#d4af6a'; ctx.globalAlpha = 0.85; ctx.lineWidth = 2.5; ctx.setLineDash([2, 8]); ctx.lineCap = 'round'; ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
      }
      // dots
      dots.forEach(dot => {
        const isSel = dot.id === selectedRef.current;
        if (dot.event === 'mine') {
          const pulse = 1 + Math.sin(now / 160) * 0.25;
          ctx.save(); ctx.globalAlpha = 0.35; ctx.fillStyle = '#facc15'; ctx.beginPath(); ctx.arc(dot.x, dot.y, (dot.size + 10) * pulse, 0, Math.PI * 2); ctx.fill(); ctx.restore();
        }
        if (isSel) {
          ctx.save(); ctx.strokeStyle = 'rgba(212,175,106,.55)'; ctx.setLineDash([5, 5]); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(dot.x, dot.y, dot.size + 10, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
        }
        const grad = ctx.createRadialGradient(dot.x - dot.size * 0.3, dot.y - dot.size * 0.3, 1, dot.x, dot.y, dot.size);
        grad.addColorStop(0, '#ffffff'); grad.addColorStop(0.35, cols[0] || '#a855f7'); grad.addColorStop(0.8, cols[1] || cols[0] || '#ec4899'); grad.addColorStop(1, 'rgba(0,0,0,.1)');
        ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(dot.x, dot.y, dot.size, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = isSel ? '#d4af6a' : 'rgba(255,255,255,.85)'; ctx.lineWidth = isSel ? 3 : 1.5; ctx.beginPath(); ctx.arc(dot.x, dot.y, dot.size, 0, Math.PI * 2); ctx.stroke();
        if (dot.event !== 'none') {
          ctx.fillStyle = '#fff'; ctx.font = `bold ${Math.max(12, Math.min(22, dot.size))}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(EVENT_ICON[dot.event], dot.x, dot.y + 1); ctx.textBaseline = 'alphabetic';
        }
        // resize handle at right edge
        const hx = dot.x + dot.size + 16, hy = dot.y;
        ctx.save(); ctx.fillStyle = '#0b0714'; ctx.strokeStyle = '#d4af6a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(hx, hy, 7, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#d4af6a'; ctx.font = 'bold 9px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('↔', hx, hy + 3); ctx.restore();
      });
      // particles
      particlesRef.current.forEach(p => { ctx.globalAlpha = p.kind === 'smoke' ? (1 - p.life / p.max) * 0.35 : Math.max(0, 1 - p.life / p.max); ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill(); }); ctx.globalAlpha = 1;

      // dummy
      const shakeX = dummy.shake > 0 ? Math.sin(now / 28) * dummy.shake * 5 : 0;
      const pulse = 1 + Math.sin(now / 700) * 0.04;
      const ddx = DX + shakeX + dummy.offX, ddy = DY + dummy.offY;
      const slowed = now < dummy.slowUntil, stunned = now < dummy.stunUntil;
      ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(DX - 46, DY - 66, 92, 9);
      ctx.fillStyle = dummy.hp > 30 ? '#22c55e' : '#ef4444'; ctx.fillRect(DX - 46, DY - 66, 92 * (dummy.hp / dummy.max), 9);
      ctx.strokeStyle = 'rgba(212,175,106,.6)'; ctx.strokeRect(DX - 46, DY - 66, 92, 9);
      ctx.save(); ctx.translate(ddx, ddy); ctx.scale(pulse, pulse);
      ctx.fillStyle = slowed ? '#1e3a8a' : stunned ? '#fef08a' : '#4c3a75'; ctx.beginPath(); ctx.arc(0, 0, 32, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = slowed ? '#1d4ed8' : '#2d2148'; ctx.beginPath(); ctx.arc(0, -6, 24, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fde68a'; ctx.beginPath(); ctx.arc(-8, -8, 4, 0, Math.PI * 2); ctx.arc(8, -8, 4, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(212,175,106,.7)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, 32, 0, Math.PI * 2); ctx.stroke();
      if (dummy.flash > 0) { ctx.fillStyle = `rgba(255,255,255,${dummy.flash * 0.7})`; ctx.beginPath(); ctx.arc(0, 0, 34, 0, Math.PI * 2); ctx.fill(); }
      ctx.restore();
      if (stunned) { ctx.fillStyle = '#facc15'; ctx.font = 'bold 14px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('✦ ✦', ddx, ddy - 42); }
      if (slowed) { ctx.fillStyle = '#60a5fa'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('❄', ddx + 26, ddy - 28); }

      // impacts
      impactsRef.current.forEach(im => {
        const age = (now - im.start) / 1000; const a = Math.max(0, 1 - age / 1.4);
        if (im.el === 'Fire') {
          ctx.save(); ctx.globalAlpha = a; ctx.strokeStyle = '#ff6b35'; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(im.x, im.y, 12 + age * 110, 0, Math.PI * 2); ctx.stroke();
          ctx.fillStyle = 'rgba(156,163,175,.5)'; for (let i = 0; i < 5; i++) { const ox = Math.cos(i * 1.3) * age * 22, oy = -age * 26 + Math.sin(i * 2) * 6; ctx.beginPath(); ctx.arc(im.x + ox, im.y + oy - 8, 6 + age * 14, 0, Math.PI * 2); ctx.fill(); }
          ctx.fillStyle = '#facc15'; ctx.beginPath(); ctx.arc(im.x, im.y, Math.max(2, 16 - age * 10), 0, Math.PI * 2); ctx.fill(); ctx.restore();
        } else if (im.el === 'Water') {
          ctx.save(); ctx.globalAlpha = a; for (let r = 0; r < 3; r++) { const rr = Math.max(0, age * 90 - r * 18); if (rr > 0) { ctx.strokeStyle = '#60a5fa'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(im.x, im.y + 44, rr, rr * 0.35, 0, 0, Math.PI * 2); ctx.stroke(); ctx.beginPath(); ctx.arc(im.x, im.y, rr, 0, Math.PI * 2); ctx.stroke(); } }
          ctx.fillStyle = 'rgba(59,130,246,.35)'; ctx.beginPath(); ctx.ellipse(im.x, im.y + 48, 34 + age * 12, 10, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
        } else if (im.el === 'Earth') {
          ctx.save(); ctx.globalAlpha = a; ctx.strokeStyle = '#78350f'; ctx.lineWidth = 2.5;
          for (let i = 0; i < 5; i++) { const ang = -Math.PI / 2 + (i - 2) * 0.5; ctx.beginPath(); ctx.moveTo(im.x, im.y + 48); ctx.lineTo(im.x + Math.cos(ang) * (30 + age * 30), im.y + 48 + Math.sin(ang) * (18 + age * 18)); ctx.stroke(); }
          for (let i = 0; i < 6; i++) { const tt = Math.min(1, age * 2); const rx = im.x + (i - 2.5) * 18; const ry = im.y + 48 - Math.sin(tt * Math.PI) * (26 + i * 4); ctx.fillStyle = i % 2 ? '#a16207' : '#78350f'; ctx.beginPath(); ctx.moveTo(rx - 8, ry + 6); ctx.lineTo(rx, ry - 10); ctx.lineTo(rx + 8, ry + 6); ctx.closePath(); ctx.fill(); }
          ctx.restore();
        } else if (im.el === 'Air') {
          ctx.save(); ctx.globalAlpha = a; ctx.strokeStyle = '#67e8f9'; ctx.lineWidth = 3;
          for (let s = 0; s < 3; s++) { ctx.beginPath(); for (let k = 0; k <= 20; k++) { const ang = age * 9 + s * 2.1 + k * 0.35; const rr = 8 + k * 3.2; const x = im.x + Math.cos(ang) * rr, y = im.y + Math.sin(ang) * rr * 0.7; if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); } ctx.stroke(); }
          ctx.restore();
        } else if (im.el === 'Lightning') {
          if (age < 0.35) { ctx.fillStyle = `rgba(255,255,255,${(1 - age / 0.35) * 0.55})`; ctx.fillRect(0, 0, CW, CH); }
          ctx.save(); ctx.globalAlpha = a; ctx.strokeStyle = '#facc15'; ctx.lineWidth = 3; ctx.shadowColor = '#facc15'; ctx.shadowBlur = 12;
          im.bolts.forEach(pts => { ctx.beginPath(); pts.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)); ctx.stroke(); });
          ctx.beginPath(); ctx.moveTo(im.x, im.y - 42); ctx.lineTo(im.x - 8, im.y - 8); ctx.lineTo(im.x + 4, im.y - 8); ctx.lineTo(im.x - 4, im.y + 34); ctx.lineTo(im.x + 10, im.y - 6); ctx.lineTo(im.x - 2, im.y - 6); ctx.closePath(); ctx.fillStyle = '#fef08a'; ctx.fill(); ctx.restore();
        }
      });

      // cast projectiles
      cast.projs.forEach(p => {
        let px = OX, py = OY, sz = 16;
        const cDense = cast.dense.length ? cast.dense : dense;
        const cTotal = cDense.length ? cDense[cDense.length - 1].dist : totalLen;
        if (p.mode === 'homing') { const f = Math.min(1, Math.max(0, p.homingT)); px = p.hx + (DX - p.hx) * f; py = p.hy + (DY - p.hy) * f; }
        else { const cp = pointAtDist(cDense, Math.min(p.dist, cTotal)); sz = cp.size; px = cp.x + (p.offsetX ? p.offsetX * 0.4 : 0); py = cp.y; }
        const grad = ctx.createRadialGradient(px - 4, py - 4, 1, px, py, Math.max(8, sz)); grad.addColorStop(0, '#fff'); grad.addColorStop(0.4, cols[0] || '#a855f7'); grad.addColorStop(1, cols[1] || '#ec4899'); ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(px, py, Math.max(8, sz), 0, Math.PI * 2); ctx.fill();
      });
      if (cast.minePos) { ctx.save(); ctx.globalAlpha = 0.25 + Math.sin(now / 120) * 0.1; ctx.fillStyle = '#facc15'; ctx.beginPath(); ctx.arc(cast.minePos.x, cast.minePos.y, 44, 0, Math.PI * 2); ctx.fill(); ctx.restore(); ctx.fillStyle = '#fff'; ctx.font = 'bold 18px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('💣', cast.minePos.x, cast.minePos.y + 6); }

      // preview orb
      if (orbPos) {
        const sz = orbPos.size;
        ctx.save(); ctx.globalAlpha = 0.25; const glow = ctx.createRadialGradient(orbPos.x, orbPos.y, 2, orbPos.x, orbPos.y, sz * 3); glow.addColorStop(0, cols[0] || '#a855f7'); glow.addColorStop(1, 'transparent'); ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(orbPos.x, orbPos.y, sz * 3, 0, Math.PI * 2); ctx.fill(); ctx.restore();
        const grad = ctx.createRadialGradient(orbPos.x - sz * 0.3, orbPos.y - sz * 0.3, 1, orbPos.x, orbPos.y, sz); grad.addColorStop(0, '#ffffff'); grad.addColorStop(0.35, cols[0] || '#a855f7'); grad.addColorStop(0.8, cols[1] || cols[0] || '#ec4899'); grad.addColorStop(1, 'rgba(0,0,0,.1)'); ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(orbPos.x, orbPos.y, sz, 0, Math.PI * 2); ctx.fill();
      }
      floatsRef.current.forEach(f => { ctx.globalAlpha = Math.max(0, 1 - f.life); ctx.fillStyle = f.color; ctx.font = `800 ${f.size}px Manrope, sans-serif`; ctx.textAlign = 'center'; ctx.strokeStyle = 'rgba(0,0,0,.8)'; ctx.lineWidth = 3; ctx.strokeText(f.text, f.x, f.y); ctx.fillText(f.text, f.x, f.y); }); ctx.globalAlpha = 1;
      if (totalFloatRef.current) { const a = Math.max(0, 1 - totalFloatRef.current.life / 1.4); ctx.globalAlpha = a; ctx.fillStyle = '#d4af6a'; ctx.font = '800 40px Cinzel, serif'; ctx.textAlign = 'center'; ctx.strokeStyle = 'rgba(0,0,0,.85)'; ctx.lineWidth = 5; ctx.strokeText(totalFloatRef.current.text, DX, DY - 84); ctx.fillText(totalFloatRef.current.text, DX, DY - 84); ctx.globalAlpha = 1; }
      ctx.fillStyle = '#d4af6a'; ctx.beginPath(); ctx.arc(OX, OY, 7, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(212,175,106,.6)'; ctx.beginPath(); ctx.arc(OX, OY, 12, 0, Math.PI * 2); ctx.stroke();
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw); return () => cancelAnimationFrame(raf);
  }, []);

  function preview() {
    if (dotsRef.current.length < 2) return;
    const dense = buildDense(dotsRef.current);
    const total = dense.length ? dense[dense.length - 1].dist : 0;
    const duration = Math.max(1.2, Math.min(2.8, total / 220));
    previewRef.current = { start: performance.now(), duration, playing: true };
  }
  function doCast() {
    if (castRef.current.active) return;
    if (dotsRef.current.length < 2) return;
    const dense = buildDense(dotsRef.current);
    const dotDists = dotsRef.current.map(dot => {
      let best = 0, bestD = 1e9;
      dense.forEach(p => { const d = Math.hypot(p.x - dot.x, p.y - dot.y); if (d < bestD) { bestD = d; best = p.dist; } });
      return { id: dot.id, dist: best, dot };
    });
    castRef.current = { active: true, projs: [{ id: projIdRef.current++, dist: 0, mode: 'fly', offsetX: 0, kind: 'main', homingT: 0, hx: 0, hy: 0, done: false, triggered: [dotsRef.current[0].id] }], total: 0, stats: { damage: statsRef.current.damage }, minePause: 0, minePos: null, dense, dotDists };
    for (let i = 0; i < 8; i++) { const a = Math.random() * Math.PI * 2; particlesRef.current.push({ x: OX, y: OY - 20, vx: Math.cos(a) * 80, vy: Math.sin(a) * 80, life: 0, max: 0.4, color: '#a855f7', r: 2, kind: 'spark' }); }
  }
  function clearDots() {
    const first = dotsRef.current[0] || makeExample()[0];
    const next = [first];
    updateDots(next); setSelectedId(first.id);
    castRef.current.active = false; castRef.current.projs = []; castRef.current.total = 0;
    dummyRef.current.hp = dummyRef.current.max; dummyRef.current.lastHit = 0; burnRef.current = null; totalFloatRef.current = null;
    previewRef.current = null;
  }
  function resetExample() {
    const ex = makeExample();
    updateDots(ex); setSelectedId(3); setElements(['Fire', 'Earth']); elementsRef.current = ['Fire', 'Earth'];
    castRef.current.active = false; castRef.current.projs = []; castRef.current.total = 0;
    dummyRef.current.hp = dummyRef.current.max; dummyRef.current.lastHit = 0; burnRef.current = null; totalFloatRef.current = null;
    previewRef.current = null; force(v => v + 1);
  }

  const onPointerDown = (e: React.MouseEvent) => {
    if (e.button === 2) return;
    const canvas = canvasRef.current!; const p = canvasPos(canvas, e);
    // handle first
    for (const dot of dotsRef.current) {
      const hx = dot.x + dot.size + 16, hy = dot.y;
      if (Math.hypot(p.x - hx, p.y - hy) < 14) {
        dragRef.current = { type: 'resize', id: dot.id, startX: p.x, startY: p.y, startSize: dot.size, moved: false };
        setSelectedId(dot.id);
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
        return;
      }
    }
    // dot body
    for (let i = dotsRef.current.length - 1; i >= 0; i--) {
      const dot = dotsRef.current[i];
      if (Math.hypot(p.x - dot.x, p.y - dot.y) < Math.max(dot.size, 18)) {
        dragRef.current = { type: 'move', id: dot.id, startX: p.x, startY: p.y, startSize: dot.size, moved: false };
        setSelectedId(dot.id);
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
        return;
      }
    }
    downEmptyRef.current = { x: p.x, y: p.y };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.MouseEvent) => {
    const canvas = canvasRef.current!; const p = canvasPos(canvas, e);
    if (dragRef.current) {
      const dr = dragRef.current;
      const dot = dotsRef.current.find(d => d.id === dr.id);
      if (!dot) return;
      if (dr.type === 'resize') {
        const dist = Math.hypot(p.x - dot.x, p.y - dot.y);
        const ns = Math.max(8, Math.min(48, Math.round(dist - 16)));
        if (ns !== dot.size) { updateDots(dotsRef.current.map(d => d.id === dr.id ? { ...d, size: ns } : d)); }
        dr.moved = true;
      } else {
        if (Math.hypot(p.x - dr.startX, p.y - dr.startY) > 5) dr.moved = true;
        if (dr.moved) {
          const cl = clampDot(p.x, p.y);
          updateDots(dotsRef.current.map(d => d.id === dr.id ? { ...d, x: cl.x, y: cl.y } : d));
        }
      }
      return;
    }
    if (downEmptyRef.current) return;
    // hover
    let found: number | null = null;
    for (let i = dotsRef.current.length - 1; i >= 0; i--) {
      const dot = dotsRef.current[i];
      if (Math.hypot(p.x - dot.x, p.y - dot.y) < Math.max(dot.size, 18)) { found = dot.id; break; }
    }
    if (found !== hoverId) setHoverId(found);
  };
  const onPointerUp = (e: React.MouseEvent) => {
    const canvas = canvasRef.current!; const p = canvasPos(canvas, e);
    if (dragRef.current) {
      const dr = dragRef.current; dragRef.current = null;
      if (dr.type === 'move' && !dr.moved) cycleDot(dr.id);
      downEmptyRef.current = null;
      return;
    }
    if (downEmptyRef.current) {
      const start = downEmptyRef.current; downEmptyRef.current = null;
      if (Math.hypot(p.x - start.x, p.y - start.y) < 5) {
        if (pendingRef.current) {
          const pend = pendingRef.current; pendingRef.current = null;
          clearTimeout(pend.timer);
          const dense = buildDense(dotsRef.current);
          let best: DensePt | null = null; let bestD = 1e9;
          dense.forEach(pt => { const d = Math.hypot(p.x - pt.x, p.y - pt.y); if (d < bestD) { bestD = d; best = pt; } });
          if (best && bestD < 26 && dotsRef.current.length < 5) {
            insertDotAt(best.x, best.y, best.size, best.seg);
          } else {
            addDotAt(p.x, p.y);
          }
        } else {
          const timer = setTimeout(() => { pendingRef.current = null; addDotAt(p.x, p.y); }, 260);
          pendingRef.current = { x: p.x, y: p.y, timer };
        }
      }
    }
  };
  const onContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    const canvas = canvasRef.current!; const p = canvasPos(canvas, e);
    for (let i = dotsRef.current.length - 1; i >= 0; i--) {
      const dot = dotsRef.current[i];
      if (Math.hypot(p.x - dot.x, p.y - dot.y) < Math.max(dot.size, 18)) { deleteDot(dot.id); return; }
    }
  };

  const selectedDot = dots.find(d => d.id === selectedId) || null;
  const hoverDot = dots.find(d => d.id === hoverId) || null;

  return (
    <div data-safe-area-inset-root style={{ boxSizing: 'border-box', paddingTop: 'var(--safe-area-inset-top)', minHeight: '100vh', background: 'var(--bg)' }} className="overflow-x-clip">
      <div className="max-w-[1080px] mx-auto px-3 sm:px-4 pb-3">
        <header className="relative pt-4 pb-2 text-center">
          <h1 className="font-display text-[clamp(22px,4vw,30px)] leading-none font-bold tracking-[0.28em] text-[#d4af6a]">SPELLCRAFT</h1>
          <div className="absolute right-0 top-1/2 -translate-y-1/2 hidden sm:flex items-center gap-1 text-[13px] font-extrabold text-[#d4af6a] min-h-[20px]" aria-label="Last casts">
            {castLog.length > 0 ? castLog.map((v, i) => <span key={i}>⚔ {v}{i < castLog.length - 1 ? ' • ' : ''}</span>) : <span className="text-[#a99bc9] opacity-70">⚔ —</span>}
          </div>
        </header>
        <div className="sm:hidden text-center text-[13px] font-extrabold text-[#d4af6a] min-h-[20px] mb-1" aria-label="Last casts">
          {castLog.length > 0 ? castLog.map((v, i) => <span key={i}>⚔ {v}{i < castLog.length - 1 ? ' • ' : ''}</span>) : <span className="text-[#a99bc9] opacity-70">⚔ —</span>}
        </div>

        <main className="flex flex-col lg:grid lg:grid-cols-[60px_1fr_86px] gap-3 items-stretch">
          <nav className="panel px-2 py-2 flex lg:flex-col flex-row flex-wrap justify-center gap-2" aria-label="Elements">
            {ELEMENTS.map(el => { const on = elements.includes(el.id); return <button key={el.id} type="button" title={el.id} aria-label={el.id} aria-pressed={on} className={`el-btn ${on ? 'on' : ''}`} onClick={() => setElements(prev => { if (prev.includes(el.id)) return prev.length > 1 ? prev.filter(x => x !== el.id) : prev; return [...prev.slice(-1), el.id]; })}>{el.emoji}</button>; })}
          </nav>

          <section className="panel p-2 sm:p-3 min-w-0">
            <div className="relative rounded-2xl overflow-hidden border border-[rgba(212,175,106,.35)]">
              <canvas ref={canvasRef} width={CW} height={CH}
                onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp}
                onPointerLeave={() => { if (!dragRef.current) setHoverId(null); }}
                onContextMenu={onContextMenu}
              />
              {selectedDot && (
                <div className="absolute z-10 flex items-center gap-1 bg-[#2d2148] border border-[#d4af6a] rounded-full pl-2 pr-1 py-0.5 shadow-lg" style={{ left: `${(selectedDot.x / CW) * 100}%`, top: `${(selectedDot.y / CH) * 100}%`, transform: 'translate(-50%,-140%)' }}>
                  <span className="text-[13px] font-extrabold text-[#d4af6a] leading-none">{selectedDot.size}</span>
                  <span className="text-[14px] leading-none">{EVENT_ICON[selectedDot.event]}</span>
                  <button type="button" title="Delete dot" aria-label="Delete dot" className="w-5 h-5 rounded-full bg-[#4a1616] text-white text-[11px] leading-none flex items-center justify-center" onClick={() => deleteDot(selectedDot.id)}>✕</button>
                </div>
              )}
              {hoverDot && hoverDot.id !== selectedId && (
                <div className="absolute z-10 bg-black/70 border border-[rgba(212,175,106,.5)] text-[#d4af6a] text-[12px] font-bold px-2 py-0.5 rounded-full pointer-events-none" style={{ left: `${(hoverDot.x / CW) * 100}%`, top: `${(hoverDot.y / CH) * 100}%`, transform: 'translate(-50%,-140%)' }}>
                  → {EVENT_ICON[NEXT_EVENT[hoverDot.event]]}
                </div>
              )}
            </div>
          </section>

          <aside className="panel px-3 py-3 flex lg:flex-col flex-row justify-around lg:justify-start gap-4" aria-label="Stats">
            {[
              { icon: '⚔', val: stats.damage, max: 140, title: 'Damage' },
              { icon: '💧', val: stats.mana, max: 100, title: 'Mana' },
              { icon: '⏱', val: stats.cooldown, max: 4, title: 'Cooldown', suffix: 's' },
            ].map(s => (
              <div key={s.title} className="flex lg:flex-col flex-row items-center gap-2 lg:gap-1 min-w-[76px]" title={s.title}>
                <span className="text-[20px] leading-none">{s.icon}</span>
                <b className="text-[18px] leading-none text-[#d4af6a]">{s.val}{s.suffix || ''}</b>
                <div className="statbar w-12 lg:w-full"><i style={{ width: `${Math.min(100, (s.val / s.max) * 100)}%` }} /></div>
              </div>
            ))}
          </aside>
        </main>

        <div className="panel mt-3 px-3 py-3">
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button type="button" className="icon-btn" title="Preview" onClick={preview} disabled={dots.length < 2}>▶</button>
            <button type="button" className="icon-btn cast" title="Cast" onClick={doCast} disabled={dots.length < 2}>🎯</button>
            <button type="button" className="icon-btn" title="Clear" onClick={clearDots}>🗑</button>
            <button type="button" className="icon-btn" title="Reset Example" onClick={resetExample}>↻</button>
          </div>
          <div className="flex flex-wrap gap-1.5 justify-center mt-3 min-h-[20px]">
            {dots.map((d, i) => <span key={d.id} className="bg-[#2a1e47] border border-[rgba(212,175,106,.3)] px-2 py-0.5 rounded-full text-[11px] text-[#d4af6a]">{i + 1} · {EVENT_ICON[d.event]} · {d.size}</span>)}
          </div>
        </div>
      </div>
    </div>
  );
}
