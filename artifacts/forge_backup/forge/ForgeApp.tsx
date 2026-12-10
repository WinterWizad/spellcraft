import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DOT_EVENT_ICON,
  ELEMENTS,
  SLOT_ORDER,
  computeSpellStats,
  elColor,
  makeForgedId,
  type ElementId,
  type ForgedSpell,
} from '../shared/forgedSpell';
import { buildDense, pointAtDist, type DensePt, type DotEvent, type ForgeDot } from '../shared/path';
import { drawElementHead, drawElementImpact, drawForgedPath, drawMinePod, paletteFor, secondaryPalette } from '../shared/spellLook';
import SpellIcon from '../shared/SpellIcon';
import { DotsEditor } from './DotsEditor';
import GraphEditor from './GraphEditor';
import { loadSpells as loadComponentSpells, saveSpell as saveComponentSpell, type ComponentSpell } from '../shared/componentSpell';

type ElId = ElementId;
type Dot = ForgeDot;
type Particle = { x: number; y: number; vx: number; vy: number; life: number; max: number; color: string; r: number; kind: string };
type FloatText = { x: number; y: number; text: string; life: number; color: string; size: number };
type CastProj = { id: number; dist: number; mode: 'fly' | 'homing' | 'done'; offsetX: number; kind: 'main' | 'child'; homingT: number; hx: number; hy: number; done: boolean; triggered: number[] };
type Impact = { el: ElId; x: number; y: number; start: number; bolts: { x: number; y: number }[][] };

const CW = 760, CH = 520, OX = 380, OY = 486, DX = 380, DY = 172;
const EVENT_ICON = DOT_EVENT_ICON;
const NEXT_EVENT: Record<DotEvent, DotEvent> = { none: 'split', split: 'mine', mine: 'burst', burst: 'none' };

function makeExample(): Dot[] {
  return [
    { id: 1, x: 380, y: 486, size: 12, event: 'none' },
    { id: 2, x: 312, y: 340, size: 18, event: 'split' },
    { id: 3, x: 410, y: 220, size: 32, event: 'burst' },
  ];
}

type Props = {
  /** Spells already saved to battle slots, for editing and overwrite warnings. */
  forged: ForgedSpell[];
  /** Both screens stay mounted; only the active one animates. */
  active: boolean;
  onSave: (spell: ForgedSpell) => void;
  onDelete: (id: string) => void;
};

export default function ForgeApp({ forged, active, onSave, onDelete }: Props) {
  const [mode, setMode] = useState<'dots' | 'graph'>('dots');
  const [elements, setElements] = useState<ElId[]>(['Fire', 'Earth']);
  const [dots, setDots] = useState<Dot[]>(() => makeExample());
  const [selectedId, setSelectedId] = useState<number | null>(3);
  const [hoverId, setHoverId] = useState<number | null>(null);
  const [castLog, setCastLog] = useState<number[]>([]);
  const [spellName, setSpellName] = useState('Ember Split');
  const [slot, setSlot] = useState(1);
  const [saveNote, setSaveNote] = useState('');
  const [, force] = useState(0);

  const handleGraphSave = useCallback((spell: ComponentSpell) => {
    // Convert component spell to legacy ForgedSpell format for battle compatibility
    // For now, save via the component spell system
    saveComponentSpell(spell);
    onSave({
      id: spell.id,
      name: spell.name,
      slot: spell.slot,
      elements: ['Fire'], // placeholder - graph spells use their own system
      dots: [],
      stats: { damage: 0, mana: spell.totalManaCost, cooldown: 1 },
      createdAt: spell.createdAt,
    });
    force(n => n + 1);
  }, [onSave]);

  const activeRef = useRef(active);
  activeRef.current = active;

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

  const stats = useMemo(() => computeSpellStats(dots, elements), [dots, elements]);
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
      const now = performance.now();
      if (!activeRef.current) { last = now; raf = requestAnimationFrame(draw); return; }
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      const dots = dotsRef.current;
      const dense = buildDense(dots);
      const totalLen = dense.length ? dense[dense.length - 1].dist : 0;
      const cols = elementsRef.current.map(elColor);

      // preview position
      let orbPos: { x: number; y: number; size: number; dist: number } | null = null;
      if (previewRef.current?.playing) {
        const elapsed = (now - previewRef.current.start) / 1000;
        if (elapsed >= previewRef.current.duration) { previewRef.current.playing = false; }
        else {
          const dist = (elapsed / previewRef.current.duration) * totalLen;
          const p = pointAtDist(dense, dist);
          orbPos = { x: p.x, y: p.y, size: p.size, dist };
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

      // impacts — the same element blooms the battle uses
      impactsRef.current.forEach(im => {
        const age = (now - im.start) / 1000;
        drawElementImpact(ctx, im.el, im.x, im.y, age, im.start);
      });

      // cast projectiles — same element heads the arena flies
      cast.projs.forEach(p => {
        let px = OX, py = OY, sz = 16, angle = -Math.PI / 2;
        const cDense = cast.dense.length ? cast.dense : dense;
        const cTotal = cDense.length ? cDense[cDense.length - 1].dist : totalLen;
        if (p.mode === 'homing') {
          const f = Math.min(1, Math.max(0, p.homingT));
          px = p.hx + (DX - p.hx) * f;
          py = p.hy + (DY - p.hy) * f;
          angle = Math.atan2(DY - py, DX - px);
        } else {
          const cp = pointAtDist(cDense, Math.min(p.dist, cTotal));
          const ahead = pointAtDist(cDense, Math.min(p.dist + 10, cTotal));
          sz = cp.size;
          px = cp.x + (p.offsetX ? p.offsetX * 0.4 : 0);
          py = cp.y;
          angle = Math.atan2(ahead.y - cp.y, ahead.x - cp.x);
        }
        drawElementHead(ctx, px, py, angle, Math.max(6, sz * 0.42), elementsRef.current, now / 1000, p.id);
      });
      if (cast.minePos) {
        drawMinePod(ctx, cast.minePos.x, cast.minePos.y, 10, true, now / 1000);
      }

      // preview — authored path trace + element head, identical to battle
      if (orbPos) {
        const els = elementsRef.current;
        const pal = paletteFor(els);
        const second = secondaryPalette(els);
        const nodes = dots.map(dot => {
          let best = 0, bestD = 1e9;
          dense.forEach(pt => { const d = Math.hypot(pt.x - dot.x, pt.y - dot.y); if (d < bestD) { bestD = d; best = pt.dist; } });
          const at = pointAtDist(dense, best);
          return { x: at.x, y: at.y, size: dot.size, dist: best, event: dot.event };
        });
        drawForgedPath(ctx, dense, nodes, orbPos.dist, pal.main, second?.main ?? pal.main);
        const ahead = pointAtDist(dense, Math.min(orbPos.dist + 10, totalLen));
        const angle = Math.atan2(ahead.y - orbPos.y, ahead.x - orbPos.x);
        drawElementHead(ctx, orbPos.x, orbPos.y, angle, Math.max(7, orbPos.size * 0.45), els, now / 1000, 1);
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

  /** Reset the target dummy / cast state whenever the canvas content is swapped. */
  function resetCastState() {
    castRef.current.active = false; castRef.current.projs = []; castRef.current.total = 0;
    dummyRef.current.hp = dummyRef.current.max; dummyRef.current.lastHit = 0;
    burnRef.current = null; totalFloatRef.current = null; previewRef.current = null;
  }

  function saveSpell() {
    if (dotsRef.current.length < 2) { setSaveNote('Draw at least two dots before saving.'); return; }
    const name = spellName.trim() || `Spell ${slot}`;
    const spell: ForgedSpell = {
      id: makeForgedId(),
      name,
      slot,
      elements: [...elementsRef.current],
      dots: dotsRef.current.map(d => ({ ...d })),
      stats: computeSpellStats(dotsRef.current, elementsRef.current),
      createdAt: Date.now(),
    };
    onSave(spell);
    const replaced = forged.some(f => f.slot === slot);
    setSaveNote(`“${name}” saved to key ${slot}${replaced ? ' (replaced)' : ''}. It is live in the Battle now.`);
  }

  function loadSpell(s: ForgedSpell) {
    const copy = s.dots.map(d => ({ ...d }));
    updateDots(copy);
    dotIdRef.current = Math.max(10, ...copy.map(d => d.id)) + 1;
    elementsRef.current = [...s.elements];
    setElements([...s.elements]);
    setSpellName(s.name);
    setSlot(s.slot);
    setSelectedId(copy[0]?.id ?? null);
    setHoverId(null);
    resetCastState();
    setCastLog([]);
    setSaveNote(`Loaded “${s.name}” from key ${s.slot}. Saving overwrites that slot.`);
  }

  function deleteSpell(s: ForgedSpell) {
    onDelete(s.id);
    setSaveNote(`Removed “${s.name}” — key ${s.slot} is back to its preset.`);
  }

  const onPointerDown = (e: React.PointerEvent) => {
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
  const onPointerMove = (e: React.PointerEvent) => {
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
  const onPointerUp = (e: React.PointerEvent) => {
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
          for (const pt of dense) { const d = Math.hypot(p.x - pt.x, p.y - pt.y); if (d < bestD) { bestD = d; best = pt; } }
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
    <div data-safe-area-inset-root style={{ boxSizing: 'border-box', paddingTop: 'var(--safe-area-inset-top)', minHeight: '100vh', background: 'var(--bg)' }} className="forge-scope overflow-x-clip">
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

        {/* Mode Tabs */}
        <div className="flex justify-center gap-2 mb-3">
          <button
            type="button"
            className={`px-4 py-2 rounded-lg font-bold text-sm transition ${mode === 'dots' ? 'bg-[#d4af37] text-[#0d0a1a]' : 'bg-[#161028] text-[#a99bc9] border border-[#3a2f55]'}`}
            onClick={() => setMode('dots')}
          >
            ● Dots
          </button>
          <button
            type="button"
            className={`px-4 py-2 rounded-lg font-bold text-sm transition ${mode === 'graph' ? 'bg-[#d4af37] text-[#0d0a1a]' : 'bg-[#161028] text-[#a99bc9] border border-[#3a2f55]'}`}
            onClick={() => setMode('graph')}
          >
            ◈ Graph
          </button>
        </div>

        {mode === 'dots' ? (
          <DotsEditor
            canvasRef={canvasRef}
            CW={CW} CH={CH}
            dots={dots} setDots={setDots}
            selectedId={selectedId} setSelectedId={setSelectedId}
            hoverId={hoverId} setHoverId={setHoverId}
            elements={elements} setElements={setElements}
            spellName={spellName} setSpellName={setSpellName}
            slot={slot} setSlot={setSlot}
            saveNote={saveNote} setSaveNote={setSaveNote}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onContextMenu={onContextMenu}
            preview={preview}
            doCast={doCast}
            clearDots={clearDots}
            resetExample={resetExample}
            saveSpell={saveSpell}
            loadSpell={loadSpell}
            deleteSpell={deleteSpell}
            stats={stats}
            castLog={castLog}
            forced={forged}
            force={force}
            forged={forged}
            dragRef={dragRef}
            downEmptyRef={downEmptyRef}
            pendingRef={pendingRef}
            previewRef={previewRef}
            particlesRef={particlesRef}
            floatsRef={floatsRef}
            impactsRef={impactsRef}
            dummyRef={dummyRef}
            castRef={castRef}
            projIdRef={projIdRef}
            totalFloatRef={totalFloatRef}
            burnRef={burnRef}
            dotIdRef={dotIdRef}
            selectedRef={selectedRef}
            activeRef={activeRef}
          />
        ) : (
          <GraphEditor onSave={handleGraphSave} onClose={() => setMode('dots')} />
        )}
      </div>
    </div>
  );
}
