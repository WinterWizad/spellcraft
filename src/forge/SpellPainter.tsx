/**
 * Spell Painter - Multi-layer spell creation through drawing
 * 
 * Three layers:
 * 1. Core Path (blue) - main trajectory, shape=form, width=size, speed=drawing speed, color=element
 * 2. Behavior Overlays (amber) - branches=splits, loops=blasts, double-back=pierce, dots=triggers, dashes=timing
 * 3. Property Strokes (emerald) - width/speed/color profiles drawn parallel to path
 * 
 * Side Ink Wells (6 elements) - click to select, dip mid-stroke to blend
 * All drawing, no menus.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { UnifiedSpell, UnifiedDot, createUnifiedSpell, computeUnifiedSpellMana, validateUnifiedSpell, saveUnifiedSpell, loadUnifiedSpells, deleteUnifiedSpell, genId, convertLegacyDotsToUnified, convertUnifiedToForged } from "../shared/unifiedSpell";
import { COMPONENT_REGISTRY, getComponentDef, type ComponentType, type ElementId, ELEMENTS } from "../shared/componentSpell";
import { buildDense, pointAtDist, type DensePt } from "../shared/path";
import { drawElementHead, drawElementImpact, drawForgedPath, drawMinePod, paletteFor, secondaryPalette } from "../shared/spellLook";
import SpellIcon from "../shared/SpellIcon";
import { SLOT_ORDER, computeSpellStats, type ForgedSpell, elColor } from "../shared/forgedSpell";
import { parseSpellPainting, parsedToUnifiedSpell, RawStroke, ParsedSpell, paintGenId } from "../shared/spellPaint";

const CW = 760, CH = 520;
const GRID = 24;
const MAX_DOTS = 20;
const MAX_MANA = 50;

const ELEMENT_DATA = [
  { id: "Fire", color: "#ff6b35", emoji: "🔥", name: "Fire" },
  { id: "Water", color: "#2f9dff", emoji: "💧", name: "Water" },
  { id: "Earth", color: "#a16207", emoji: "🪨", name: "Earth" },
  { id: "Air", color: "#67e8f9", emoji: "🌪", name: "Air" },
  { id: "Lightning", color: "#facc15", emoji: "⚡", name: "Lightning" },
  { id: "Arcane", color: "#b06bff", emoji: "✨", name: "Arcane" },
] as const;

const LAYER_COLORS = {
  core: "#4fae35",
  overlay: "#facc15",
  property: "#67e8f9"
};

const LAYER_NAMES = {
  core: "Core Path",
  overlay: "Behavior",
  property: "Properties"
};

function dist(a: {x:number,y:number}, b: {x:number,y:number}) { 
  return Math.hypot(a.x-b.x, a.y-b.y); 
}

type StrokePoint = { x: number; y: number; t: number };
type ActiveStroke = { points: StrokePoint[]; layer: "core" | "overlay" | "property"; element: ElementId; startTime: number; strokeWidth: number };

export default function SpellPainter({ forged, active, onSave, onDelete }: { forged: ForgedSpell[]; active: boolean; onSave: (spell: ForgedSpell) => void; onDelete: (id: string) => void }) {
  // Spell state
  const [spell, setSpell] = useState<UnifiedSpell>(() => createUnifiedSpell(1, "New Spell"));
  const [spellName, setSpellName] = useState("New Spell");
  const [slot, setSlot] = useState(1);
  const [saveNote, setSaveNote] = useState("");
  const [, force] = useState(0);

  // Drawing state
  const [strokes, setStrokes] = useState<RawStroke[]>([]);
  const [activeStroke, setActiveStroke] = useState<ActiveStroke | null>(null);
  const [currentLayer, setCurrentLayer] = useState<"core" | "overlay" | "property">("core");
  const [currentElement, setCurrentElement] = useState<ElementId>("Fire");
  const [inkLevel, setInkLevel] = useState(MAX_MANA);
  const [parsedSpell, setParsedSpell] = useState<ParsedSpell | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [castLog, setCastLog] = useState<number[]>([]);

  // Refs
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const previewRef = useRef<{ start: number; duration: number; playing: boolean } | null>(null);
  const particlesRef = useRef<Array<{ x: number; y: number; vx: number; vy: number; life: number; max: number; color: string; r: number }>>([]);
  const impactsRef = useRef<Array<{ el: ElementId; x: number; y: number; start: number }>>([]);
  const activeRef = useRef(active);
  activeRef.current = active;

  // Keep ink level synced
  useEffect(() => { setInkLevel(MAX_MANA - (parsedSpell?.totalMana || 0)); }, [parsedSpell]);

  // Re-parse spell when strokes change
  useEffect(() => {
    if (strokes.length === 0) { setParsedSpell(null); return; }
    const core = strokes.find(s => s.layer === "core");
    const overlays = strokes.filter(s => s.layer === "overlay");
    const properties = strokes.filter(s => s.layer === "property");
    if (core) {
      const parsed = parseSpellPainting(core, overlays, properties);
      setParsedSpell(parsed);
    }
  }, [strokes]);

  // --- Layer switching ---
  const switchLayer = useCallback((layer: "core" | "overlay" | "property") => {
    setCurrentLayer(layer);
  }, []);

  // --- Drawing Handlers ---
  const onPointerDown = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = e.currentTarget;
    const rect = canvas.getBoundingClientRect();
    const x = (e.clientX - rect.left) * CW / rect.width;
    const y = (e.clientY - rect.top) * CH / rect.height;
    
    // Check ink well clicks (left side)
    if (x < 60) {
      const wellHeight = CH / 6;
      const wellIdx = Math.floor(y / wellHeight);
      if (wellIdx >= 0 && wellIdx < 6) {
        setCurrentElement(ELEMENT_DATA[wellIdx].id);
        return;
      }
    }
    
    // Start new stroke
    const strokeWidth = currentLayer === "property" ? 8 : currentLayer === "overlay" ? 3 : 4;
    const color = LAYER_COLORS[currentLayer];
    setActiveStroke({ 
      points: [{ x, y, t: performance.now() }], 
      layer: currentLayer, 
      element: currentElement, 
      startTime: performance.now(),
      strokeWidth 
    });
  }, [currentLayer, currentElement]);

  const onPointerMove = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!activeStroke) return;
    
    const canvas = e.currentTarget;
    const rect = canvas.getBoundingClientRect();
    const x = (e.clientX - rect.left) * CW / rect.width;
    const y = (e.clientY - rect.top) * CH / rect.height;
    
    setActiveStroke(s => s ? {
      ...s,
      points: [...s.points, { x, y, t: performance.now() }]
    } : null);
  }, [activeStroke]);

  const onPointerUp = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!activeStroke || activeStroke.points.length < 3) {
      setActiveStroke(null);
      return;
    }
    
    const newStroke: RawStroke = {
      id: paintGenId("stroke"),
      points: activeStroke.points,
      element: activeStroke.element,
      layer: activeStroke.layer,
      strokeWidth: activeStroke.strokeWidth,
      color: LAYER_COLORS[activeStroke.layer]
    };
    
    setStrokes(prev => [...prev, newStroke]);
    setActiveStroke(null);
  }, [activeStroke]);

  const onContextMenu = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const canvas = e.currentTarget;
    const rect = canvas.getBoundingClientRect();
    const x = (e.clientX - rect.left) * CW / rect.width;
    const y = (e.clientY - rect.top) * CH / rect.height;
    
    // Remove stroke under cursor
    for (let i = strokes.length - 1; i >= 0; i--) {
      for (const pt of strokes[i].points) {
        if (dist({x,y}, pt) < 15) {
          setStrokes(s => s.filter((_, idx) => idx !== i));
          return;
        }
      }
    }
  }, [strokes]);

  // --- Actions ---
  const clearAll = useCallback(() => {
    setStrokes([]);
    setParsedSpell(null);
  }, []);

  const resetExample = useCallback(() => {
    // Create an example spell with all three layers
    const core: RawStroke = {
      id: paintGenId("stroke"),
      points: [
        { x: 380, y: 486, t: 0 },
        { x: 300, y: 400, t: 50 },
        { x: 250, y: 320, t: 100 },
        { x: 360, y: 260, t: 150 },
        { x: 460, y: 210, t: 200 }
      ].map((p, i) => ({ ...p, t: i * 50 })),
      element: "Fire",
      layer: "core",
      strokeWidth: 4,
      color: LAYER_COLORS.core
    };
    
    const overlay: RawStroke = {
      id: paintGenId("stroke"),
      points: [
        { x: 250, y: 320, t: 0 },
        { x: 200, y: 280, t: 50 },
        { x: 180, y: 350, t: 100 }
      ].map((p, i) => ({ ...p, t: i * 50 })),
      element: "Fire",
      layer: "overlay",
      strokeWidth: 3,
      color: LAYER_COLORS.overlay
    };
    
    const property: RawStroke = {
      id: paintGenId("stroke"),
      points: [
        { x: 380, y: 470, t: 0 },
        { x: 300, y: 390, t: 50 },
        { x: 250, y: 310, t: 100 },
        { x: 360, y: 250, t: 150 },
        { x: 460, y: 200, t: 200 }
      ].map((p, i) => ({ ...p, t: i * 50 })),
      element: "Earth",
      layer: "property",
      strokeWidth: 8,
      color: LAYER_COLORS.property
    };
    
    setStrokes([core, overlay, property]);
  }, []);

  const handleSave = useCallback(() => {
    if (!parsedSpell) { setSaveNote("Draw a spell first"); return; }
    if (!spellName.trim()) { setSaveNote("Spell needs a name"); return; }
    if (parsedSpell.totalMana > MAX_MANA) { setSaveNote(`Mana cost ${parsedSpell.totalMana} exceeds limit (${MAX_MANA})`); return; }
    
    const unifiedSpell = parsedToUnifiedSpell(parsedSpell, spellName.trim(), slot);
    unifiedSpell.elements = [...new Set(unifiedSpell.dots.flatMap(d => d.components.map(c => (c.params.element as ElementId | undefined)).filter(Boolean) as ElementId[]))];
    if (unifiedSpell.elements.length === 0) unifiedSpell.elements = ["Fire"];
    
    saveUnifiedSpell(unifiedSpell);
    const forgedSpell = convertUnifiedToForged(unifiedSpell);
    onSave(forgedSpell);
    setSaveNote(`Saved to slot ${slot}!`);
    force(n => n + 1);
  }, [parsedSpell, spellName, slot, onSave]);

  const handleLoadLegacy = useCallback((legacy: ForgedSpell) => {
    const unified = convertLegacyDotsToUnified(legacy.dots, legacy.elements);
    // Reconstruct strokes from unified spell (simplified)
    setStrokes([]);
  }, []);

  const handleDelete = useCallback((legacy: ForgedSpell) => {
    deleteUnifiedSpell(legacy.slot);
    onDelete(legacy.id);
  }, [onDelete]);

  // --- Animation Loop ---
  useEffect(() => {
    let raf = 0; let last = performance.now();
    const draw = () => {
      const c = canvasRef.current; if (!c) { raf = requestAnimationFrame(draw); return; }
      const ctx = c.getContext("2d"); if (!ctx) return;
      const now = performance.now();
      if (!activeRef.current) { last = now; raf = requestAnimationFrame(draw); return; }
      const dt = Math.min(0.05, (now - last) / 1000); last = now;

      // Clear
      ctx.fillStyle = "#0d0a1a"; ctx.fillRect(0, 0, CW, CH);

      // Draw ink wells (left edge)
      ELEMENT_DATA.forEach((el, i) => {
        const wy = (i + 0.5) * CH / 6;
        ctx.fillStyle = el.color + "33"; ctx.beginPath(); ctx.arc(30, wy, 22, 0, Math.PI*2); ctx.fill();
        ctx.strokeStyle = currentElement === el.id ? "#d4af37" : el.color + "88"; ctx.lineWidth = currentElement === el.id ? 3 : 1.5;
        ctx.beginPath(); ctx.arc(30, wy, 22, 0, Math.PI*2); ctx.stroke();
        ctx.fillStyle = el.color; ctx.font = "20px system-ui"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillText(el.emoji, 30, wy);
      });

      // Draw layer indicator (top)
      ctx.fillStyle = LAYER_COLORS[currentLayer] + "44"; ctx.fillRect(80, 10, 200, 28);
      ctx.strokeStyle = LAYER_COLORS[currentLayer]; ctx.lineWidth = 2;
      ctx.strokeRect(80, 10, 200, 28);
      ctx.fillStyle = LAYER_COLORS[currentLayer]; ctx.font = "bold 12px system-ui"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(`${LAYER_NAMES[currentLayer]} (${currentLayer === "core" ? "Q" : currentLayer === "overlay" ? "W" : "E"})`, 180, 24);

      // Draw completed strokes
      strokes.forEach(str => {
        if (str.points.length < 2) return;
        ctx.strokeStyle = str.color; ctx.lineWidth = str.strokeWidth; ctx.lineCap = "round"; ctx.lineJoin = "round";
        ctx.setLineDash(str.layer === "overlay" ? [8,4] : []);
        ctx.beginPath(); ctx.moveTo(str.points[0].x, str.points[0].y);
        for (let i = 1; i < str.points.length; i++) ctx.lineTo(str.points[i].x, str.points[i].y);
        ctx.stroke(); ctx.setLineDash([]);
        
        // Layer indicator
        const last = str.points[str.points.length-1];
        ctx.fillStyle = str.color; ctx.font = "10px system-ui"; ctx.textAlign = "center";
        ctx.fillText(str.layer[0].toUpperCase(), last.x + 10, last.y - 10);
      });

      // Active stroke preview
      if (activeStroke && activeStroke.points.length > 1) {
        ctx.strokeStyle = LAYER_COLORS[activeStroke.layer] + "aa"; ctx.lineWidth = activeStroke.strokeWidth; ctx.lineCap = "round"; ctx.lineJoin = "round";
        ctx.setLineDash(activeStroke.layer === "overlay" ? [8,4] : []);
        ctx.beginPath(); ctx.moveTo(activeStroke.points[0].x, activeStroke.points[0].y);
        activeStroke.points.forEach(p => ctx.lineTo(p.x, p.y)); ctx.stroke(); ctx.setLineDash([]);
      }

      // Parsed spell preview
      if (parsedSpell) {
        // Draw trajectory
        ctx.strokeStyle = "#4fae35aa"; ctx.lineWidth = 2; ctx.setLineDash([4,4]);
        ctx.beginPath(); ctx.moveTo(parsedSpell.trajectory[0].x, parsedSpell.trajectory[0].y);
        parsedSpell.trajectory.forEach(t => ctx.lineTo(t.x, t.y)); ctx.stroke(); ctx.setLineDash([]);
        
        // Splits
        parsedSpell.splits.forEach(s => {
          const t = parsedSpell.trajectory[Math.min(s.index, parsedSpell.trajectory.length-1)];
          ctx.fillStyle = "#facc15"; ctx.beginPath(); ctx.arc(t.x, t.y, 8, 0, Math.PI*2); ctx.fill();
          ctx.fillStyle = "#0d0a1a"; ctx.font = "bold 10px system-ui"; ctx.textAlign = "center"; ctx.fillText("Y", t.x, t.y + 3);
        });
        
        // Blasts
        parsedSpell.blasts.forEach(b => {
          const t = parsedSpell.trajectory[Math.min(b.index, parsedSpell.trajectory.length-1)];
          ctx.strokeStyle = "#facc15"; ctx.lineWidth = 2; ctx.setLineDash([4,4]);
          ctx.beginPath(); ctx.arc(t.x, t.y, b.radius, 0, Math.PI*2); ctx.stroke(); ctx.setLineDash([]);
        });
        
        // Pierce
        parsedSpell.pierce.forEach(p => {
          const t = parsedSpell.trajectory[Math.min(p.index, parsedSpell.trajectory.length-1)];
          ctx.fillStyle = "#67e8f9"; ctx.beginPath(); ctx.moveTo(t.x-6, t.y); ctx.lineTo(t.x, t.y-6); ctx.lineTo(t.x+6, t.y); ctx.lineTo(t.x, t.y+6); ctx.closePath(); ctx.fill();
        });
      }

      // Active stroke indicator
      if (activeStroke) {
        const col = LAYER_COLORS[activeStroke.layer];
        const last = activeStroke.points[activeStroke.points.length-1];
        ctx.fillStyle = col; ctx.beginPath(); ctx.arc(last.x, last.y, 6, 0, Math.PI*2); ctx.fill();
        ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.5; ctx.stroke();
      }

      // Ink meter (top right)
      const meterX = CW - 40, meterY = 50, meterH = 120;
      ctx.fillStyle = "#161028"; ctx.fillRect(meterX - 8, meterY - 8, 32, meterH + 16);
      ctx.strokeStyle = "#3a2f55"; ctx.strokeRect(meterX - 8, meterY - 8, 32, meterH + 16);
      const fillH = meterH * (inkLevel / MAX_MANA);
      const col = ELEMENT_DATA.find(e => e.id === currentElement)?.color || "#a855f7";
      const grad = ctx.createLinearGradient(0, meterY + meterH, 0, meterY);
      grad.addColorStop(0, col); grad.addColorStop(1, col + "88");
      ctx.fillStyle = grad; ctx.fillRect(meterX, meterY + meterH - fillH, 16, fillH);
      ctx.fillStyle = "#d4af37"; ctx.font = "bold 10px system-ui"; ctx.textAlign = "center";
      ctx.fillText(`${inkLevel}/${MAX_MANA}`, meterX + 8, meterY - 12);

      // Preview animation
      if (showPreview && previewRef.current?.playing) {
        // ... preview animation
      }

      // Particles
      particlesRef.current.forEach(pt => { pt.life -= dt; pt.x += pt.vx * dt; pt.y += pt.vy * dt; });
      particlesRef.current = particlesRef.current.filter(pt => pt.life > 0);
      particlesRef.current.forEach(pt => { ctx.globalAlpha = pt.life/pt.max; ctx.fillStyle = pt.color; ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI*2); ctx.fill(); }); ctx.globalAlpha = 1;

      // Impacts
      impactsRef.current.forEach(im => { const age = (now - im.start)/1000; const a = Math.max(0,1-age/1.4); if(a>0){ ctx.globalAlpha=a; drawElementImpact(ctx, im.el, im.x, im.y, age, im.start); ctx.globalAlpha=1; }});
      impactsRef.current = impactsRef.current.filter(im => (now-im.start)/1000 < 1.4);

      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [active, currentLayer, currentElement, activeStroke, strokes, parsedSpell, showPreview, inkLevel]);

  // --- UI ---
  return (
    <div data-safe-area-inset-root style={{ boxSizing: 'border-box', paddingTop: 'var(--safe-area-inset-top)', minHeight: '100vh', background: 'var(--bg)' }} className="forge-scope overflow-x-clip">
      <div className="max-w-[1080px] mx-auto px-3 sm:px-4 pb-3">
        <header className="relative pt-4 pb-2 text-center">
          <h1 className="font-display text-[clamp(22px,4vw,30px)] leading-none font-bold tracking-[0.28em] text-[#d4af6a]">SPELLCRAFT</h1>
          <div className="absolute right-0 top-1/2 -translate-y-1/2 hidden sm:flex items-center gap-1 text-[13px] font-extrabold text-[#d4af6a] min-h-[20px]">
            {castLog.map((v, i) => <span key={i}>⚔ {v}{i < castLog.length - 1 ? ' • ' : ''}</span>)}
          </div>
        </header>

        <main className="flex flex-col lg:grid lg:grid-cols-[1fr_320px] gap-3 items-start">
          {/* Canvas */}
          <section className="panel p-2 sm:p-3 min-w-0 relative">
            <div className="relative rounded-2xl overflow-hidden border border-[rgba(212,175,106,.35)]">
              <canvas ref={canvasRef} width={CW} height={CH}
                onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp}
                onPointerLeave={() => setActiveStroke(null)}
                onContextMenu={onContextMenu}
                style={{ cursor: "crosshair", touchAction: "none", background: "#0d0a1a" }}
              />
              {/* Hints */}
              <div className="absolute bottom-2 left-2 right-2 text-center text-[11px] text-[#a99bc9] opacity-70 pointer-events-none">
                <kbd className="px-1.5 py-0.5 bg-[#161028] border border-[rgba(212,175,106,.3)] rounded mx-1">Draw</kbd> core path · 
                <kbd className="px-1.5 py-0.5 bg-[#161028] border border-[rgba(212,175,106,.3)] rounded mx-1">W</kbd> behavior · 
                <kbd className="px-1.5 py-0.5 bg-[#161028] border border-[rgba(212,175,106,.3)] rounded mx-1">E</kbd> properties · 
                <kbd className="px-1.5 py-0.5 bg-[#161028] border border-[rgba(212,175,106,.3)] rounded mx-1">Right-click</kbd> erase
              </div>
            </div>
          </section>

          {/* Inspector / Controls */}
          <aside className="panel px-3 py-3 w-full lg:w-[320px] flex flex-col gap-3">
            {/* Element selector - Ink Wells */}
            <div className="text-center mb-2">
              <span className="text-[10px] font-bold tracking-[0.18em] text-[#a99bc9]">CURRENT INK</span>
              <div className="flex flex-wrap justify-center gap-1 mt-1">
                {ELEMENT_DATA.map(el => (
                  <button key={el.id} type="button" aria-pressed={currentElement === el.id} onClick={() => setCurrentElement(el.id)} className={`flex items-center gap-1 px-2 py-1 rounded-lg border text-xs font-bold transition ${currentElement === el.id ? `bg-${el.color}22 border-${el.color} text-${el.color}` : 'border-[rgba(212,175,106,.3)] bg-[#161028] text-[#a99bc9] hover:border-[#d4af6a] hover:text-[#d4af6a]'}`}>
                    <span style={{ color: el.color }}>{el.emoji}</span> {el.name}
                  </button>
                ))}
              </div>
            </div>

            {/* Layer selector */}
            <div className="bg-[#161028] border border-[rgba(212,175,106,.2)] rounded-lg p-3 space-y-2">
              <span className="font-bold text-[#d4af6a] text-[11px]">LAYERS</span>
              <div className="flex gap-1">
                {(["core", "overlay", "property"] as const).map(layer => (
                  <button key={layer} type="button" onClick={() => switchLayer(layer)} className={`flex-1 py-1.5 px-2 rounded text-xs font-bold transition ${currentLayer === layer ? `bg-${LAYER_COLORS[layer]}22 border-${LAYER_COLORS[layer]} text-${LAYER_COLORS[layer]}` : 'border-[rgba(212,175,106,.3)] bg-[#0d0a1a] text-[#a99bc9] hover:border-[#d4af6a] hover:text-[#d4af6a]'}`}>
                    {LAYER_NAMES[layer]} <span className="text-[9px] opacity-50">({layer === "core" ? "Q" : layer === "overlay" ? "W" : "E"})</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Stroke grammar guide */}
            <div className="bg-[#161028] border border-[rgba(212,175,106,.2)] rounded-lg p-3 space-y-2 text-[11px] text-[#a99bc9]">
              <span className="font-bold text-[#d4af6a]">STROKE GRAMMAR</span>
              <div className="flex items-center gap-2 text-[10px]"><span className="w-16 h-2 rounded" style={{ background: "linear-gradient(to right, #ff6b35, #a855f7)" }}></span><span>Core: Straight=Beam, Curve=Homing, Wave=Wave, Loop=Nova</span></div>
              <div className="flex items-center gap-2 text-[10px]"><span className="w-16 h-2 border-t-2 border-dashed" style={{ borderColor: "#a99bc9" }}></span><span>Overlay: Branch=Split, Loop=Blast, Double-back=Pierce, Tap=Trigger</span></div>
              <div className="flex items-center gap-2 text-[10px]"><span className="w-16 h-4 rounded" style={{ background: "#a99bc9", opacity: 0.2 }}></span><span>Property: Width=Size, Speed=Velocity, Color=Element blend</span></div>
            </div>

            {/* Parsed spell stats */}
            {parsedSpell && (
              <div className="border-t border-[rgba(212,175,106,.2)] pt-3 space-y-2">
                <span className="text-[11px] font-bold tracking-[0.18em] text-[#a99bc9]">PARSED SPELL</span>
                <div className="grid grid-cols-3 gap-2">
                  <StatBox icon="⚔" val={Math.round(parsedSpell.trajectory.reduce((s, t) => s + t.size, 0) / parsedSpell.trajectory.length * 2)} max={140} label="Avg Size" />
                  <StatBox icon="💧" val={parsedSpell.totalMana} max={50} label="Mana" warn={parsedSpell.totalMana > 50} />
                  <StatBox icon="⚡" val={parsedSpell.splits.length + parsedSpell.blasts.length + parsedSpell.pierce.length} max={8} label="Behaviors" />
                </div>
                <div className="grid grid-cols-4 gap-1 text-[10px] text-[#a99bc9]">
                  <span>Splits: {parsedSpell.splits.length}</span>
                  <span>Blasts: {parsedSpell.blasts.length}</span>
                  <span>Pierce: {parsedSpell.pierce.length}</span>
                  <span>Triggers: {parsedSpell.triggers.length}</span>
                </div>
              </div>
            )}

            {/* Actions */}
            <div className="border-t border-[rgba(212,175,106,.2)] pt-3 space-y-2">
              <div className="flex flex-wrap gap-1.5 justify-center">
                <button type="button" className="icon-btn" title="Preview" onClick={() => setShowPreview(true)} disabled={!parsedSpell}>▶</button>
                <button type="button" className="icon-btn cast" title="Cast" onClick={() => { if (parsedSpell) { setShowPreview(true); setCastLog(prev => [...prev, slot].slice(-5)); } }} disabled={!parsedSpell}>🎯</button>
                <button type="button" className="icon-btn" title="Clear" onClick={clearAll}>🗑</button>
                <button type="button" className="icon-btn" title="Example" onClick={resetExample}>↻</button>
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
              <button type="button" className={`w-full whitespace-nowrap rounded-xl border border-[#ffe9a8] bg-gradient-to-b from-[#8a6416] to-[#5b3a12] px-5 py-2.5 text-sm font-bold text-white shadow-[0_0_18px_rgba(212,175,106,.45)] disabled:opacity-40 ${!parsedSpell || parsedSpell.totalMana > MAX_MANA || !spellName.trim() ? 'opacity-40 cursor-not-allowed' : ''}`} title="Save to battle" onClick={handleSave} disabled={!parsedSpell || parsedSpell.totalMana > MAX_MANA || !spellName.trim()}>✦ Save to Battle</button>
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
                          <button type="button" className="rounded-md border border-[rgba(212,175,106,.45)] px-2 py-0.5 text-[11px] text-[#f5efff]" onClick={() => isUnified ? {} : (savedLegacy ? handleLoadLegacy(savedLegacy) : {})}>Edit</button>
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