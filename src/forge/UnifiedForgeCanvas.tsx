import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  UnifiedSpell,
  UnifiedDot,
  UnifiedComponent,
  createUnifiedSpell,
  computeUnifiedSpellMana,
  validateUnifiedSpell,
  saveUnifiedSpell,
  loadUnifiedSpells,
  deleteUnifiedSpell,
  genId,
  convertLegacyDotsToUnified,
  convertUnifiedToForged,
  buildUnifiedDense,
} from "../shared/unifiedSpell";
import {
  COMPONENT_REGISTRY,
  getComponentDef,
  getComponentsByCategory,
  type ComponentType,
  type ComponentDef,
  type ElementId,
  ELEMENTS,
} from "../shared/componentSpell";
import { buildDense, pointAtDist, type DensePt } from "../shared/path";
import { drawElementHead, drawElementImpact, drawForgedPath, drawMinePod, paletteFor, secondaryPalette } from "../shared/spellLook";
import SpellIcon from "../shared/SpellIcon";
import { SLOT_ORDER, computeSpellStats, type ForgedSpell, elColor, type ElementId as ForgedElementId } from "../shared/forgedSpell";
import { loadSpells as loadComponentSpells } from "../shared/componentSpell";

type Dot = UnifiedDot;
type Component = UnifiedComponent;

const CW = 760, CH = 520, OX = 380, OY = 486;
const EVENT_ICON = { none: "○", split: "✦", mine: "💣", burst: "💥" } as const;
const GRID_SIZE = 24;
function snap(v: number) { return Math.round(v / GRID_SIZE) * GRID_SIZE; }

type Props = {
  forged: ForgedSpell[];
  active: boolean;
  onSave: (spell: ForgedSpell) => void;
  onDelete: (id: string) => void;
};

export default function UnifiedForgeCanvas({ forged, active, onSave, onDelete }: Props) {
  // Spell state
  const [spell, setSpell] = useState<UnifiedSpell>(() => createUnifiedSpell(1, "New Spell"));
  const [spellName, setSpellName] = useState("New Spell");
  const [slot, setSlot] = useState(1);
  const [elements, setElements] = useState<ElementId[]>(["Fire"]);
  const [saveNote, setSaveNote] = useState("");
  const [hoverDotId, setHoverDotId] = useState<number | null>(null);
  const [selectedDotId, setSelectedDotId] = useState<number | null>(null);
  const [showComponentPalette, setShowComponentPalette] = useState<number | null>(null); // dotId whose palette is open
  const [paletteCategory, setPaletteCategory] = useState<ComponentDef["category"]>("projectile");
  const [castLog, setCastLog] = useState<number[]>([]);
  const [, force] = useState(0);

  // Refs for animation loop
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dotsRef = useRef<UnifiedDot[]>([]);
  const elementsRef = useRef<ElementId[]>(["Fire"]);
  const previewRef = useRef<{ start: number; duration: number; playing: boolean } | null>(null);
  const particlesRef = useRef<Array<{ x: number; y: number; vx: number; vy: number; life: number; max: number; color: string; r: number; kind: string }>>([]);
  const floatsRef = useRef<Array<{ x: number; y: number; text: string; life: number; color: string; size: number }>>([]);
  const impactsRef = useRef<Array<{ el: ElementId; x: number; y: number; start: number }>>([]);
  const dummyRef = useRef({ hp: 100, max: 100, flash: 0, shake: 0, lastHit: 0, offX: 0, offY: 0, slowUntil: 0, stunUntil: 0 });
  const castRef = useRef<{ active: boolean; projs: any[]; total: number; stats: { damage: number }; minePause: number; minePos: { x: number; y: number } | null; dense: DensePt[]; dotDists: Array<{ id: number; dist: number; dot: Dot }> }>({ active: false, projs: [], total: 0, stats: { damage: 0 }, minePause: 0, minePos: null, dense: [], dotDists: [] });
  const activeRef = useRef(active);
  activeRef.current = active;

  // Keep refs in sync
  useEffect(() => { dotsRef.current = spell.dots; }, [spell.dots]);
  useEffect(() => { elementsRef.current = elements; }, [elements]);

  // Recompute mana when spell changes
  const totalMana = useMemo(() => computeUnifiedSpellMana(spell.dots), [spell.dots]);
  useEffect(() => {
    setSpell(s => ({ ...s, totalManaCost: totalMana }));
  }, [totalMana]);

  // --- Dot manipulation ---
  const updateSpell = useCallback((updater: (prev: UnifiedSpell) => UnifiedSpell) => {
    setSpell(updater);
  }, []);

  const updateDot = useCallback((dotId: number, patch: Partial<UnifiedDot>) => {
    updateSpell(s => ({
      ...s,
      dots: s.dots.map(d => d.id === dotId ? { ...d, ...patch } : d),
    }));
  }, [updateSpell]);

  const addDotAt = useCallback((x: number, y: number) => {
    if (spell.dots.length >= 8) return; // max dots
    const cl = clampDot(x, y);
    const newDot: UnifiedDot = {
      id: genId("dot"),
      x: cl.x, y: cl.y, size: 22, event: "none", components: [],
    };
    updateSpell(s => ({ ...s, dots: [...s.dots, newDot] }));
    setSelectedDotId(newDot.id);
  }, [spell.dots.length, updateSpell]);

  const insertDotAt = useCallback((x: number, y: number, afterDotId: number) => {
    if (spell.dots.length >= 8) return;
    const cl = clampDot(x, y);
    const newDot: UnifiedDot = { id: genId("dot"), x: cl.x, y: cl.y, size: 22, event: "none", components: [] };
    updateSpell(s => {
      const idx = s.dots.findIndex(d => d.id === afterDotId);
      if (idx === -1) return s;
      const next = [...s.dots];
      next.splice(idx + 1, 0, newDot);
      return { ...s, dots: next };
    });
    setSelectedDotId(newDot.id);
  }, [spell.dots.length, updateSpell]);

  const deleteDot = useCallback((dotId: number) => {
    if (spell.dots.length <= 2) return;
    updateSpell(s => ({ ...s, dots: s.dots.filter(d => d.id !== dotId) }));
    if (selectedDotId === dotId) setSelectedDotId(null);
    if (showComponentPalette === dotId) setShowComponentPalette(null);
  }, [spell.dots.length, selectedDotId, updateSpell]);

  const clampDot = (x: number, y: number) => ({ x: Math.max(12, Math.min(CW - 12, x)), y: Math.max(12, Math.min(CH - 12, y)) });

  const canvasPos = (canvas: HTMLCanvasElement, e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) * CW / r.width, y: (e.clientY - r.top) * CH / r.height };
  };

  // --- Component attachment ---
  const addComponentToDot = useCallback((dotId: number, compType: ComponentType) => {
    const def = getComponentDef(compType);
    const params: Record<string, string | number | boolean | { x: number; y: number }> = {};
    def.inputs.forEach(p => { params[p.key] = p.default as string | number | boolean | { x: number; y: number }; });
    const newComp: UnifiedComponent = { id: genId("comp"), type: compType, params };
    updateDot(dotId, { components: [...spell.dots.find(d => d.id === dotId)!.components, newComp] });
    setShowComponentPalette(null);
  }, [spell.dots, updateDot]);

  const removeComponentFromDot = useCallback((dotId: number, compId: number) => {
    updateDot(dotId, { components: spell.dots.find(d => d.id === dotId)!.components.filter(c => c.id !== compId) });
  }, [spell.dots, updateDot]);

  const updateComponentParam = useCallback((dotId: number, compId: number, key: string, value: string | number | boolean | { x: number; y: number }) => {
    updateDot(dotId, {
      components: spell.dots.find(d => d.id === dotId)!.components.map(c =>
        c.id === compId ? { ...c, params: { ...c.params, [key]: value } } : c
      ),
    });
  }, [spell.dots, updateDot]);

  // --- Pointer handlers ---
  const onPointerDown = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    const pos = canvasPos(e.currentTarget, e);
    const target = e.target as HTMLElement;

    // Check if clicking a component badge (handled by badge onClick)
    if (target.closest(".comp-badge")) return;

    // Check if clicking a dot
    for (const dot of spell.dots) {
      const dx = pos.x - dot.x;
      const dy = pos.y - dot.y;
      if (dx * dx + dy * dy < Math.max(dot.size, 18) ** 2) {
        setSelectedDotId(dot.id);
        if (e.button === 2) { // right click - delete
          deleteDot(dot.id);
        }
        return;
      }
    }

    // Check if clicking on path segment (insert dot)
    if (e.button === 0 && spell.dots.length >= 2) {
      const dense = buildDense(spell.dots.map(d => ({ id: d.id, x: d.x, y: d.y, size: d.size, event: d.event })));
      if (dense.length >= 2) {
        for (let i = 1; i < dense.length; i++) {
          const a = dense[i - 1], b = dense[i];
          const segLen = Math.hypot(b.x - a.x, b.y - a.y);
          if (segLen < 1) continue;
          const t = ((pos.x - a.x) * (b.x - a.x) + (pos.y - a.y) * (b.y - a.y)) / (segLen * segLen);
          if (t >= 0 && t <= 1) {
            const projX = a.x + t * (b.x - a.x);
            const projY = a.y + t * (b.y - a.y);
            const dist = Math.hypot(pos.x - projX, pos.y - projY);
            if (dist < 12) {
              const seg = i - 1;
              const dotAfter = spell.dots[seg + 1];
              if (dotAfter) insertDotAt(pos.x, pos.y, dotAfter.id);
              break;
            }
          }
        }
      }
    }

    // Click empty space - add dot at end
    if (e.button === 0) {
      const lastDot = spell.dots[spell.dots.length - 1];
      addDotAt(pos.x, pos.y);
    }
  }, [spell.dots, addDotAt, insertDotAt, deleteDot]);

  const onPointerMove = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!activeRef.current) return;
    const pos = canvasPos(e.currentTarget, e);
    let found = false;
    for (const dot of spell.dots) {
      const dx = pos.x - dot.x;
      const dy = pos.y - dot.y;
      if (dx * dx + dy * dy < Math.max(dot.size, 18) ** 2) {
        setHoverDotId(dot.id);
        found = true;
        break;
      }
    }
    if (!found) setHoverDotId(null);
  }, [spell.dots]);

  const onContextMenu = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const pos = canvasPos(e.currentTarget, e);
    for (const dot of spell.dots) {
      const dx = pos.x - dot.x;
      const dy = pos.y - dot.y;
      if (dx * dx + dy * dy < Math.max(dot.size, 18) ** 2) {
        deleteDot(dot.id);
        return;
      }
    }
  }, [spell.dots, deleteDot]);

  // --- Preview / Cast / Clear / Reset ---
  const preview = useCallback(() => {
    if (spell.dots.length < 2) return;
    const dense = buildUnifiedDenseForPreview(spell.dots);
    const totalLen = dense[dense.length - 1].dist;
    previewRef.current = { start: performance.now(), duration: Math.max(1, totalLen / 600), playing: true };
  }, [spell.dots]);

  const clearDots = useCallback(() => {
    const startDot: UnifiedDot = { id: genId("dot"), x: 380, y: 486, size: 22, event: "none", components: [] };
    setSpell(createUnifiedSpell(slot, spellName));
    setSelectedDotId(startDot.id);
  }, [slot, spellName]);

  const resetExample = useCallback(() => {
    const example: UnifiedSpell = {
      id: String(genId("spell")),
      name: "Example Spell",
      slot,
      dots: [
        { id: genId("dot"), x: 380, y: 486, size: 22, event: "none", components: [{ id: genId("comp"), type: "trigger.onCast", params: {} }] },
        { id: genId("dot"), x: 300, y: 400, size: 28, event: "none", components: [{ id: genId("comp"), type: "projectile.spread", params: { count: 3, angle: 30, damage: 8, speed: 550, lifetime: 1.2, size: 7, element: "Fire" } }] },
        { id: genId("dot"), x: 250, y: 320, size: 30, event: "none", components: [{ id: genId("comp"), type: "aura.orbital", params: { count: 4, radius: 120, speed: 180, damage: 8, duration: 6, size: 10, element: "Earth" } }] },
        { id: genId("dot"), x: 360, y: 260, size: 34, event: "none", components: [{ id: genId("comp"), type: "trigger.timed", params: { delay: 1, repeat: false, interval: 1, maxRepeats: 1 } }] },
      ],
      elements: ["Fire", "Earth"],
      createdAt: Date.now(),
      totalManaCost: 0,
    };
    example.totalManaCost = computeUnifiedSpellMana(example.dots);
    setSpell(example);
    setSpellName("Example Spell");
    setElements(["Fire", "Earth"]);
  }, [slot]);

  // --- Save / Load / Delete ---
  const handleSave = useCallback(() => {
    const validation = validateUnifiedSpell({ ...spell, name: spellName, slot, elements, createdAt: Date.now(), totalManaCost: totalMana });
    if (!validation.valid) { setSaveNote(validation.errors.join(", ")); return; }

    const unifiedSpell: UnifiedSpell = { ...spell, name: spellName, slot, elements, createdAt: Date.now(), totalManaCost: totalMana };
    saveUnifiedSpell(unifiedSpell);

    // Also save as legacy ForgedSpell for battle compatibility
    const forgedSpell = convertUnifiedToForged(unifiedSpell);
    onSave(forgedSpell);

    setSaveNote(`Saved to slot ${slot}!`);
    force(n => n + 1);
  }, [spell, spellName, slot, elements, totalMana, onSave]);

  const handleLoadLegacy = useCallback((legacy: ForgedSpell) => {
    const unified = convertLegacyDotsToUnified(legacy.dots, legacy.elements);
    const dense = buildUnifiedDense(unified);
    const totalMana = computeUnifiedSpellMana(unified);
    const newSpell: UnifiedSpell = {
      id: String(genId("spell")),
      name: legacy.name,
      slot: legacy.slot,
      dots: unified,
      elements: legacy.elements,
      createdAt: legacy.createdAt,
      totalManaCost: totalMana,
    };
    setSpell(newSpell);
    setSpellName(legacy.name);
    setSlot(legacy.slot);
    setElements(legacy.elements);
    setSelectedDotId(unified[0]?.id || null);
  }, []);

  const handleLoadComponent = useCallback((componentSpell: any) => {
    // Convert component spell to unified
    // (simplified - would need proper conversion)
  }, []);

  const handleDelete = useCallback((legacy: ForgedSpell) => {
    deleteUnifiedSpell(legacy.slot);
    onDelete(legacy.id);
  }, [onDelete]);

  // --- Animation loop ---
  useEffect(() => {
    let raf = 0; let last = performance.now();
    const draw = () => {
      const c = canvasRef.current; if (!c) { raf = requestAnimationFrame(draw); return; }
      const ctx = c.getContext("2d"); if (!ctx) return;
      const now = performance.now();
      if (!activeRef.current) { last = now; raf = requestAnimationFrame(draw); return; }
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      const dots = dotsRef.current;
      const dense = buildUnifiedDenseForPreview(dots);
      const totalLen = dense.length ? dense[dense.length - 1].dist : 0;
      const cols = elementsRef.current.map(elColor);

      // Background
      ctx.fillStyle = "#0d0a1a"; ctx.fillRect(0, 0, CW, CH);

      // Path preview
      if (dense.length >= 2) {
        ctx.strokeStyle = "rgba(212,175,55,0.3)"; ctx.lineWidth = 2; ctx.setLineDash([8, 8]);
        ctx.beginPath(); ctx.moveTo(dense[0].x, dense[0].y);
        for (let i = 1; i < dense.length; i++) ctx.lineTo(dense[i].x, dense[i].y);
        ctx.stroke(); ctx.setLineDash([]);
      }

      // Preview orb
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

      // Trail particles at orb / first dot
      const trailAnchor = orbPos || dense[0] || { x: OX, y: OY, size: 22 };
      particlesRef.current.push({
        x: trailAnchor.x + (Math.random() - 0.5) * 6,
        y: trailAnchor.y + (Math.random() - 0.5) * 6,
        vx: (Math.random() - 0.5) * 20, vy: -30 - Math.random() * 40,
        life: 0.6, max: 0.6, color: cols[0] || "#a855f7", r: 2 + Math.random() * 3, kind: "trail",
      });

      // Draw components on dots (badges rendered via React overlay, but we can draw indicators here)
      dots.forEach(dot => {
        if (dot.components.length > 0) {
          ctx.fillStyle = "rgba(212,175,55,0.3)";
          ctx.beginPath(); ctx.arc(dot.x, dot.y, dot.size + 8, 0, Math.PI * 2); ctx.fill();
        }
      });

      // Update & draw particles
      for (const pt of particlesRef.current) {
        pt.life -= dt; pt.x += pt.vx * dt; pt.y += pt.vy * dt;
        pt.vx *= Math.pow(0.02, dt); pt.vy *= Math.pow(0.02, dt);
      }
      particlesRef.current = particlesRef.current.filter(pt => pt.life > 0);
      for (const pt of particlesRef.current) {
        ctx.globalAlpha = Math.max(0, pt.life / pt.max);
        ctx.fillStyle = pt.color; ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Draw dots
      dots.forEach(dot => {
        const isSelected = dot.id === selectedDotId;
        const isHover = dot.id === hoverDotId && dot.id !== selectedDotId;
        ctx.fillStyle = isSelected ? "#d4af37" : isHover ? "rgba(212,175,55,0.8)" : "#2a1e47";
        ctx.strokeStyle = isSelected ? "#fff" : "#3a2f55";
        ctx.lineWidth = isSelected ? 3 : 2;
        ctx.beginPath(); ctx.arc(dot.x, dot.y, dot.size, 0, Math.PI * 2);
        ctx.fill(); ctx.stroke();

        // Component count indicator
        if (dot.components.length > 0) {
          ctx.fillStyle = "#d4af37";
          ctx.font = "bold 11px system-ui";
          ctx.textAlign = "center";
          ctx.fillText(dot.components.length.toString(), dot.x, dot.y + 4);
        }
      });

      // Preview orb
      if (orbPos) {
        const sz = orbPos.size;
        ctx.save(); ctx.globalAlpha = 0.25;
        const glow = ctx.createRadialGradient(orbPos.x, orbPos.y, 2, orbPos.x, orbPos.y, sz * 3);
        glow.addColorStop(0, cols[0] || "#a855f7"); glow.addColorStop(1, "transparent");
        ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(orbPos.x, orbPos.y, sz * 3, 0, Math.PI * 2); ctx.fill(); ctx.restore();
        const grad = ctx.createRadialGradient(orbPos.x - sz * 0.3, orbPos.y - sz * 0.3, 1, orbPos.x, orbPos.y, sz);
        grad.addColorStop(0, "#ffffff"); grad.addColorStop(0.35, cols[0] || "#a855f7"); grad.addColorStop(0.8, cols[1] || cols[0] || "#ec4899"); grad.addColorStop(1, "rgba(0,0,0,.1)");
        ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(orbPos.x, orbPos.y, sz, 0, Math.PI * 2); ctx.fill();
      }

      // Float text
      for (const f of floatsRef.current) {
        f.life -= dt; f.y -= 42 * dt;
      }
      floatsRef.current = floatsRef.current.filter(f => f.life > 0);
      ctx.font = "700 18px Georgia, serif"; ctx.textAlign = "center";
      for (const f of floatsRef.current) {
        ctx.globalAlpha = Math.max(0, f.life / 0.75);
        ctx.fillStyle = f.color; ctx.fillText(f.text, f.x, f.y);
      }
      ctx.globalAlpha = 1;

      // Impacts
      impactsRef.current.forEach(im => {
        const age = (now - im.start) / 1000; const a = Math.max(0, 1 - age / 1.4);
        if (a > 0) { ctx.globalAlpha = a; drawElementImpact(ctx, im.el, im.x, im.y, age, im.start); ctx.globalAlpha = 1; }
      });
      impactsRef.current = impactsRef.current.filter(im => (now - im.start) / 1000 < 1.4);

      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [active, selectedDotId, hoverDotId]);

  // Helper for preview dense
  function buildUnifiedDenseForPreview(dots: UnifiedDot[]): DensePt[] {
    return buildDense(dots.map(d => ({ id: d.id, x: d.x, y: d.y, size: d.size, event: d.event })));
  }

  // --- Selected dot inspector ---
  const selectedDot = spell.dots.find(d => d.id === selectedDotId);
  const hoverDot = spell.dots.find(d => d.id === hoverDotId);

  // --- Render ---
  return (
    <div data-safe-area-inset-root style={{ boxSizing: 'border-box', paddingTop: 'var(--safe-area-inset-top)', minHeight: '100vh', background: 'var(--bg)' }} className="forge-scope overflow-x-clip">
      <div className="max-w-[1080px] mx-auto px-3 sm:px-4 pb-3">
        <header className="relative pt-4 pb-2 text-center">
          <h1 className="font-display text-[clamp(22px,4vw,30px)] leading-none font-bold tracking-[0.28em] text-[#d4af6a]">SPELLCRAFT</h1>
        </header>

        <main className="flex flex-col lg:grid lg:grid-cols-[1fr_320px] gap-3 items-start">
          {/* Canvas + Component Palette */}
          <section className="panel p-2 sm:p-3 min-w-0 relative">
            <div className="relative rounded-2xl overflow-hidden border border-[rgba(212,175,106,.35)]">
              <canvas ref={canvasRef} width={CW} height={CH}
                onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={() => {}}
                onPointerLeave={() => setHoverDotId(null)}
                onContextMenu={onContextMenu}
                style={{ cursor: "crosshair", touchAction: "none" }}
              />
              {/* Component palette overlay */}
              {showComponentPalette && (
                <ComponentPaletteOverlay
                  dotId={showComponentPalette}
                  dot={spell.dots.find(d => d.id === showComponentPalette)!}
                  category={paletteCategory}
                  setCategory={setPaletteCategory}
                  onAddComponent={addComponentToDot}
                  onClose={() => setShowComponentPalette(null)}
                />
              )}
              {/* Selected dot badge */}
              {selectedDot && (
                <div className="absolute z-10 flex items-center gap-1 bg-[#2d2148] border border-[#d4af6a] rounded-full pl-2 pr-1 py-0.5 shadow-lg" style={{ left: `${(selectedDot.x / CW) * 100}%`, top: `${(selectedDot.y / CH) * 100}%`, transform: 'translate(-50%,-140%)' }}>
                  <span className="text-[13px] font-extrabold text-[#d4af6a] leading-none">{selectedDot.size}</span>
                  <span className="text-[14px] leading-none">{EVENT_ICON[selectedDot.event]}</span>
                  <button type="button" title="Add component" aria-label="Add component" className="w-5 h-5 rounded-full bg-[#5b3a12] text-white text-[11px] leading-none flex items-center justify-center" onClick={() => setShowComponentPalette(selectedDot.id)}>+</button>
                  <button type="button" title="Delete dot" aria-label="Delete dot" className="w-5 h-5 rounded-full bg-[#4a1616] text-white text-[11px] leading-none flex items-center justify-center" onClick={() => deleteDot(selectedDot.id)}>✕</button>
                </div>
              )}
              {/* Hover dot hint */}
              {hoverDot && hoverDot.id !== selectedDotId && (
                <div className="absolute z-10 bg-black/70 border border-[rgba(212,175,106,.5)] text-[#d4af6a] text-[12px] font-bold px-2 py-0.5 rounded-full pointer-events-none" style={{ left: `${(hoverDot.x / CW) * 100}%`, top: `${(hoverDot.y / CH) * 100}%`, transform: 'translate(-50%,-140%)' }}>
                  Click to select · Right-click to delete
                </div>
              )}
            </div>
          </section>

          {/* Inspector / Component Palette Trigger */}
          <aside className="panel px-3 py-3 w-full lg:w-[320px] flex flex-col gap-3">
            {/* Element picker */}
            <div className="flex flex-wrap gap-1 justify-center">
              {ELEMENTS.map(el => (
                <button key={el.id} type="button" title={el.id} aria-label={el.id} aria-pressed={elements.includes(el.id)} className={`el-btn ${elements.includes(el.id) ? 'on' : ''}`} onClick={() => setElements(prev => { if (prev.includes(el.id)) return prev.length > 1 ? prev.filter(x => x !== el.id) : prev; return [...prev.slice(-1), el.id]; })}>{el.emoji}</button>
              ))}
            </div>

            {/* Selected dot component inspector */}
            {selectedDot ? (
              <div className="space-y-3 border-t border-[rgba(212,175,106,.2)] pt-3">
                <h3 className="text-[11px] font-bold tracking-[0.18em] text-[#a99bc9]">DOT COMPONENTS</h3>
                {selectedDot.components.length === 0 ? (
                  <button type="button" className="w-full py-3 bg-[#161028] border border-[rgba(212,175,106,.3)] rounded-lg text-[#d4af6a] text-sm" onClick={() => setShowComponentPalette(selectedDot.id)}>
                    + Add Component
                  </button>
                ) : (
                  <div className="space-y-2">
                    {selectedDot.components.map(comp => (
                      <ComponentInspector
                        key={comp.id}
                        comp={comp}
                        dotId={selectedDot.id}
                        onParamChange={updateComponentParam}
                        onRemove={removeComponentFromDot}
                      />
                    ))}
                    <button type="button" className="w-full py-2 bg-[#161028] border border-[rgba(212,175,106,.3)] rounded-lg text-[#d4af6a] text-sm" onClick={() => setShowComponentPalette(selectedDot.id)}>
                      + Add Another Component
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="text-center text-[13px] text-[#a99bc9] py-8">Click a dot to configure components</div>
            )}

            {/* Stats */}
            <div className="border-t border-[rgba(212,175,106,.2)] pt-3 space-y-2">
              <h3 className="text-[11px] font-bold tracking-[0.18em] text-[#a99bc9]">STATS</h3>
              <div className="grid grid-cols-3 gap-2">
                <StatBox icon="⚔" val={Math.round(spell.dots.reduce((s, d) => s + d.components.filter(c => c.type.startsWith("projectile") || c.type.startsWith("aura")).reduce((sum, c) => sum + (c.params.damage as number || 0), 0), 0))} max={140} label="Damage" />
                <StatBox icon="💧" val={totalMana} max={50} label="Mana" warn={totalMana > 50} />
                <StatBox icon="⏱" val={Number((0.5 + totalMana * 0.05).toFixed(1))} max={4} label="Cooldown" suffix="s" />
              </div>
            </div>

            {/* Actions */}
            <div className="border-t border-[rgba(212,175,106,.2)] pt-3 space-y-2">
              <div className="flex flex-wrap gap-1.5 justify-center">
                <button type="button" className="icon-btn" title="Preview" onClick={preview} disabled={spell.dots.length < 2}>▶</button>
                <button type="button" className="icon-btn cast" title="Cast at Dummy" onClick={preview} disabled={spell.dots.length < 2}>🎯</button>
                <button type="button" className="icon-btn" title="Clear" onClick={clearDots}>🗑</button>
                <button type="button" className="icon-btn" title="Reset Example" onClick={resetExample}>↻</button>
              </div>
              <div className="flex flex-wrap gap-1.5 justify-center min-h-[20px]">
                {spell.dots.map((d, i) => (
                  <span key={d.id} className={`px-2 py-0.5 rounded-full text-[11px] ${d.id === selectedDotId ? 'bg-[#d4af37] text-[#0d0a1a]' : 'bg-[#2a1e47] border border-[rgba(212,175,106,.3)] text-[#d4af6a]'}`}>
                    {i + 1} · {d.components.length}c
                  </span>
                ))}
              </div>
            </div>

            {/* Save */}
            <div className="border-t border-[rgba(212,175,106,.2)] pt-3 space-y-2" aria-label="Save spell to battle">
              <div className="flex flex-wrap items-end justify-center gap-2">
                <label className="flex flex-col gap-1 text-[10px] font-bold tracking-[0.18em] text-[#a99bc9] w-full sm:w-[190px]">
                  SPELL NAME
                  <input value={spellName} maxLength={24} onChange={e => setSpellName(e.target.value)} placeholder="Name your spell" className="w-full rounded-lg border border-[rgba(212,175,106,.5)] bg-[#1a1330] px-3 py-2 text-sm font-normal tracking-normal text-white outline-none focus:border-[#d4af6a]" />
                </label>
                <label className="flex flex-col gap-1 text-[10px] font-bold tracking-[0.18em] text-[#a99bc9]">
                  BATTLE KEY
                  <div className="flex flex-wrap gap-1">
                    {SLOT_ORDER.map(k => (
                      <button key={k} type="button" aria-pressed={slot === k} title={`Save to key ${k}`} onClick={() => setSlot(k)} className={`h-8 w-8 rounded-lg border text-[12px] font-bold ${slot === k ? 'border-[#d4af6a] bg-[#5b3a12] text-white' : 'border-[rgba(212,175,106,.35)] bg-[#241a3d] text-[#e9dcc0]'}`}>{k}</button>
                    ))}
                  </div>
                </label>
              </div>
              <button type="button" className={`w-full whitespace-nowrap rounded-xl border border-[#ffe9a8] bg-gradient-to-b from-[#8a6416] to-[#5b3a12] px-5 py-2.5 text-sm font-bold text-white shadow-[0_0_18px_rgba(212,175,106,.45)] disabled:opacity-40 ${totalMana > 50 || !spellName.trim() ? 'opacity-40 cursor-not-allowed' : ''}`} title="Save to battle" onClick={handleSave} disabled={totalMana > 50 || !spellName.trim() || spell.dots.length < 2}>✦ Save to Battle</button>
              {saveNote && <p className="m-0 mt-2 text-center text-[11px] text-[#d4af6a]">{saveNote}</p>}
            </div>

            {/* Saved slots */}
            <div className="border-t border-[rgba(212,175,106,.2)] pt-3" aria-label="Saved spells">
              <h3 className="text-[11px] font-bold tracking-[0.18em] text-[#a99bc9] mb-2">SAVED SLOTS</h3>
              <p className="text-[10px] text-[#a99bc9] opacity-70 mb-3">Unified spells + legacy dots spells</p>
              <div className="grid gap-1.5 sm:grid-cols-2 max-h-64 overflow-auto">
                {SLOT_ORDER.map(k => {
                  const savedLegacy = forged.find(f => f.slot === k);
                  const savedUnified = loadUnifiedSpells().find(s => s.slot === k);
                  const saved = savedUnified ?? savedLegacy;
                  const isUnified = !!savedUnified;
                  const displayName = saved ? saved.name : "Preset slot";
                  const displayStat = isUnified 
                    ? `${(saved as UnifiedSpell).totalManaCost} mana`
                    : (savedLegacy ? `${savedLegacy.stats?.damage ?? 0} dmg` : "—");
                  return (
                    <div key={k} className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 ${saved ? 'border-[rgba(212,175,106,.55)] bg-[#221a42]' : 'border-[rgba(212,175,106,.18)] bg-[#161028]'}`}>
                      <span className="flex h-7 w-7 flex-none items-center justify-center rounded-md bg-black/40 text-[12px] font-bold text-[#f5efff]">{k}</span>
                      <span className={`text-[10px] ${isUnified ? 'text-[#4fae35]' : 'text-[#a855f7]'}`}>{isUnified ? '◈' : '●'}</span>
                      <SpellIcon slot={k} forged={savedLegacy ?? null} size={22} />
                      <span className="min-w-0 flex-1 truncate text-[12px]">{displayName}</span>
                      {saved && (
                        <>
                          <span className="text-[10px] text-[#a99bc9]">{displayStat}</span>
                          <button type="button" className="rounded-md border border-[rgba(212,175,106,.45)] px-2 py-0.5 text-[11px] text-[#f5efff]" onClick={() => isUnified ? handleLoadComponent(saved as UnifiedSpell) : (savedLegacy ? handleLoadLegacy(savedLegacy) : {})}>Edit</button>
                          <button type="button" aria-label={`Delete ${displayName}`} className="rounded-md border border-[#ef4444] bg-[#4a1616] px-1.5 py-0.5 text-[11px] text-white" onClick={() => savedLegacy ? handleDelete(savedLegacy) : {}}>✕</button>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </aside>
        </main>
      </div>
    </div>
  );
}

// --- Sub-components ---

function ComponentPaletteOverlay({ dotId, dot, category, setCategory, onAddComponent, onClose }: {
  dotId: number; dot: UnifiedDot; category: ComponentDef["category"]; setCategory: (c: ComponentDef["category"]) => void;
  onAddComponent: (dotId: number, type: ComponentType) => void; onClose: () => void;
}) {
  const categories = ["projectile", "aura", "trigger", "modifier"] as const;
  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/70" onClick={onClose}>
      <div className="bg-[#161028] border border-[rgba(212,175,106,.5)] rounded-xl p-4 w-full max-w-md max-h-[80vh] overflow-auto" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-[#d4af6a] font-bold">Add Component to Dot</h3>
          <button onClick={onClose} className="text-[#a99bc9] hover:text-white">✕</button>
        </div>
        <div className="flex gap-1 mb-3 border-b border-[rgba(212,175,106,.3)] pb-2">
          {categories.map(cat => (
            <button key={cat} type="button" onClick={() => setCategory(cat)} className={`px-3 py-1 text-xs rounded ${category === cat ? 'bg-[#d4af37] text-[#0d0a1a]' : 'text-[#a99bc9] hover:text-white'}`}>{cat}</button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2">
          {getComponentsByCategory(category).map(def => (
            <button key={def.type} type="button" onClick={() => { onAddComponent(dotId, def.type); onClose(); }} className="p-2 text-left bg-[#0d0a1a] border border-[rgba(212,175,106,.3)] rounded-lg hover:border-[#d4af6a] transition">
              <div className="font-bold text-[#d4af6a] text-sm">{def.name}</div>
              <div className="text-[10px] text-[#a99bc9]">{def.baseManaCost} mana</div>
              <div className="text-[10px] text-[#a99bc9] opacity-70 mt-1">{def.description}</div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function ComponentInspector({ comp, dotId, onParamChange, onRemove }: {
  comp: UnifiedComponent; dotId: number; onParamChange: (dotId: number, compId: number, key: string, value: string | number | boolean | { x: number; y: number }) => void; onRemove: (dotId: number, compId: number) => void;
}) {
  const def = getComponentDef(comp.type);
  return (
    <div className="bg-[#161028] border border-[rgba(212,175,106,.3)] rounded-lg p-2 space-y-1">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-bold text-[#d4af6a]">{def.name}</span>
        <button onClick={() => onRemove(dotId, comp.id)} className="text-[10px] text-[#ef4444] hover:text-white">✕</button>
      </div>
      {def.inputs.map(p => (
        <div key={p.key} className="space-y-1">
          <label className="text-[10px] text-[#a99bc9]">{p.label}</label>
          {p.type === "number" && (
            <input type="range" min={p.min ?? 0} max={p.max ?? 100} step={p.step ?? 1} value={comp.params[p.key] as number ?? p.default} onChange={e => onParamChange(dotId, comp.id, p.key, Number(e.target.value))} className="w-full accent-[#d4af37]" />
          )}
          {p.type === "boolean" && (
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input type="checkbox" checked={comp.params[p.key] as boolean ?? p.default} onChange={e => onParamChange(dotId, comp.id, p.key, e.target.checked)} />
              <span>Enabled</span>
            </label>
          )}
          {p.type === "element" && (
            <select value={comp.params[p.key] as string ?? p.default} onChange={e => onParamChange(dotId, comp.id, p.key, e.target.value)} className="w-full px-2 py-1 bg-[#0d0a1a] border border-[rgba(212,175,106,.3)] rounded text-white text-sm">
              {ELEMENTS.map(el => <option key={el.id} value={el.id}>{el.emoji} {el.id}</option>)}
            </select>
          )}
        </div>
      ))}
    </div>
  );
}

function StatBox({ icon, val, max, label, suffix, warn }: { icon: string; val: number; max: number; label: string; suffix?: string; warn?: boolean }) {
  const pct = Math.min(100, (val / max) * 100);
  return (
    <div className="flex flex-col items-center gap-1">
      <span className="text-[18px]">{icon}</span>
      <b className={`text-[16px] ${warn ? 'text-[#ef4444]' : 'text-[#d4af6a]'}`}>{val}{suffix || ''}</b>
      <div className="w-full h-1.5 bg-[#161028] rounded overflow-hidden">
        <div className={`h-full bg-gradient-to-r from-[#d4af37] to-[#4fae35] transition-all duration-300`} style={{ width: `${pct}%` }} />
      </div>
      <span className="text-[9px] text-[#a99bc9]">{label}</span>
    </div>
  );
}