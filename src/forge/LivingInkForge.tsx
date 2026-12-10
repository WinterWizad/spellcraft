/**
 * Living Ink - Creative Spell Forging
 * 
 * Draw with elemental inks. The drawing IS the spell.
 * - Solid stroke = projectile path
 * - Loop/circle = aura (orbital/nova/field)  
 * - Dashed marks = triggers
 * - Thick overlay = modifiers
 * - Color = element (from ink wells)
 * - Ink meter = mana budget
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { UnifiedSpell, UnifiedDot, UnifiedComponent, createUnifiedSpell, computeUnifiedSpellMana, validateUnifiedSpell, saveUnifiedSpell, loadUnifiedSpells, deleteUnifiedSpell, genId, convertLegacyDotsToUnified, convertUnifiedToForged } from "../shared/unifiedSpell";
import { COMPONENT_REGISTRY, getComponentDef, getComponentsByCategory, type ComponentType, type ComponentDef, type ElementId, ELEMENTS } from "../shared/componentSpell";
import { buildDense, pointAtDist, type DensePt } from "../shared/path";
import { drawElementHead, drawElementImpact, drawForgedPath, drawMinePod, paletteFor, secondaryPalette } from "../shared/spellLook";
import SpellIcon from "../shared/SpellIcon";
import { SLOT_ORDER, computeSpellStats, type ForgedSpell, elColor } from "../shared/forgedSpell";

const CW = 760, CH = 520, OX = 380, OY = 486;
const GRID = 24;
const MAX_DOTS = 8;
const MAX_MANA = 50;

const ELEMENT_DATA = [
  { id: "Fire", color: "#ff6b35", emoji: "🔥", name: "Fire" },
  { id: "Water", color: "#2f9dff", emoji: "💧", name: "Water" },
  { id: "Earth", color: "#a16207", emoji: "🪨", name: "Earth" },
  { id: "Air", color: "#67e8f9", emoji: "🌪", name: "Air" },
  { id: "Lightning", color: "#facc15", emoji: "⚡", name: "Lightning" },
  { id: "Arcane", color: "#b06bff", emoji: "✨", name: "Arcane" },
] as const;

function snap(v: number) { return Math.round(v / GRID) * GRID; }
function dist(a: {x:number,y:number}, b: {x:number,y:number}) { return Math.hypot(a.x-b.x, a.y-b.y); }
function angle(a: {x:number,y:number}, b: {x:number,y:number}) { return Math.atan2(b.y-a.y, b.x-a.x); }

type StrokePoint = { x: number; y: number; t: number };
type ActiveStroke = { points: StrokePoint[]; element: ElementId; startTime: number };

export default function LivingInkForge({ forged, active, onSave, onDelete }: { forged: ForgedSpell[]; active: boolean; onSave: (spell: ForgedSpell) => void; onDelete: (id: string) => void }) {
  // Spell state
  const [spell, setSpell] = useState<UnifiedSpell>(() => createUnifiedSpell(1, "New Spell"));
  const [spellName, setSpellName] = useState("New Spell");
  const [slot, setSlot] = useState(1);
  const [saveNote, setSaveNote] = useState("");
  const [, force] = useState(0);

  // Ink state
  const [currentElement, setCurrentElement] = useState<ElementId>("Fire");
  const [inkLevel, setInkLevel] = useState(MAX_MANA);

  // Drawing state
  const [strokes, setStrokes] = useState<Array<{ points: {x:number,y:number}[]; element: ElementId; type: "path"|"aura"|"trigger"|"modifier"; component?: ComponentType }>>([]);
  const [activeStroke, setActiveStroke] = useState<ActiveStroke | null>(null);
  const [hoverDot, setHoverDot] = useState<number | null>(null);
  const [selectedDot, setSelectedDot] = useState<number | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [castLog, setCastLog] = useState<number[]>([]);

  // Refs
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const previewRef = useRef<{ start: number; duration: number; playing: boolean } | null>(null);
  const particlesRef = useRef<Array<{ x: number; y: number; vx: number; vy: number; life: number; max: number; color: string; r: number }>>([]);
  const impactsRef = useRef<Array<{ el: ElementId; x: number; y: number; start: number }>>([]);
  const dotsRef = useRef<UnifiedDot[]>([]);
  const elementsRef = useRef<ElementId[]>(["Fire"]);
  const activeRef = useRef(active);
  activeRef.current = active;

  // Keep refs synced
  useEffect(() => { dotsRef.current = spell.dots; }, [spell.dots]);
  useEffect(() => { elementsRef.current = spell.dots.flatMap(d => d.components.map(c => c.params.element as ElementId).filter(Boolean)).filter((v,i,a)=>a.indexOf(v)===i) || ["Fire"]; }, [spell.dots]);
  useEffect(() => { setInkLevel(MAX_MANA - computeUnifiedSpellMana(spell.dots)); }, [spell.dots]);

  // Recompute mana
  const totalMana = useMemo(() => computeUnifiedSpellMana(spell.dots), [spell.dots]);

  // --- Stroke Recognition ---
  const recognizeStroke = useCallback((points: {x:number,y:number}[], element: ElementId) => {
    if (points.length < 3) return { type: "path" as const, component: "projectile.bullet" as ComponentType };
    
    const start = points[0];
    const end = points[points.length - 1];
    const d = dist(start, end);
    const pathLen = points.reduce((sum, p, i) => i>0 ? sum + dist(p, points[i-1]) : sum, 0);
    const straightness = d / Math.max(1, pathLen);
    
    // Loop/closed shape → aura
    if (straightness < 0.4 && d < 80) {
      const area = Math.abs(points.reduce((sum, p, i) => {
        const next = points[(i+1)%points.length];
        return sum + (p.x * next.y - next.x * p.y);
      }, 0) / 2);
      if (area > 400) return { type: "aura" as const, component: area > 2000 ? "aura.nova" : "aura.orbital" as ComponentType };
    }
    
    // Dashed/jagged → trigger
    const directionChanges = points.slice(2).filter((p, i) => {
      const a = angle(points[i+1], p);
      const b = angle(p, points[i+2] || p);
      return Math.abs(a - b) > 1.2;
    }).length;
    if (directionChanges > points.length * 0.3) {
      return { type: "trigger" as const, component: "trigger.onHit" as ComponentType };
    }
    
    // Thick/parallel → modifier (detected by pressure/speed in real implementation)
    // For now: long straight stroke with consistent speed = projectile
    return { type: "path" as const, component: straightness > 0.8 ? "projectile.bullet" : "projectile.spread" as ComponentType };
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
    
    // Check dot clicks
    for (let i = 0; i < spell.dots.length; i++) {
      const dot = spell.dots[i];
      if (dist({x,y}, dot) < Math.max(dot.size, 20)) {
        setSelectedDot(i);
        if (e.button === 2) { // right click - remove dot
          if (spell.dots.length > 2) {
            setSpell(s => ({ ...s, dots: s.dots.filter((_, idx) => idx !== i) }));
            setSelectedDot(null);
          }
        }
        return;
      }
    }
    
    // Start new stroke
    setActiveStroke({ points: [{ x, y, t: performance.now() }], element: currentElement, startTime: performance.now() });
  }, [spell.dots, currentElement]);

  const onPointerMove = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!activeStroke) {
      // Hover detection
      const canvas = e.currentTarget;
      const rect = canvas.getBoundingClientRect();
      const x = (e.clientX - rect.left) * CW / rect.width;
      const y = (e.clientY - rect.top) * CH / rect.height;
      let found = false;
      for (let i = 0; i < spell.dots.length; i++) {
        if (dist({x,y}, spell.dots[i]) < Math.max(spell.dots[i].size, 20)) {
          setHoverDot(i); found = true; break;
        }
      }
      if (!found) setHoverDot(null);
      return;
    }
    
    const canvas = e.currentTarget;
    const rect = canvas.getBoundingClientRect();
    const x = (e.clientX - rect.left) * CW / rect.width;
    const y = (e.clientY - rect.top) * CH / rect.height;
    
    setActiveStroke(s => s ? {
      ...s,
      points: [...s.points, { x, y, t: performance.now() }]
    } : null);
  }, [activeStroke, spell.dots]);

  const onPointerUp = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!activeStroke) return;
    
    if (activeStroke.points.length >= 3) {
      const recognition = recognizeStroke(activeStroke.points, activeStroke.element);
      const newStrokes = [...strokes, { 
        points: activeStroke.points, 
        element: activeStroke.element, 
        type: recognition.type,
        component: recognition.component 
      }];
      setStrokes(newStrokes);
      
      // Convert stroke to components on dots
      // For simplicity: apply to nearest dot or create new dots along path
      const dense = activeStroke.points.length > 10 ? activeStroke.points.filter((_,i)=>i%3===0) : activeStroke.points;
      setSpell(s => {
        const newDots = [...s.dots];
        dense.forEach((pt, idx) => {
          // Find nearest existing dot or create new
          let nearestIdx = -1;
          let nearestDist = 30;
          newDots.forEach((d, i) => {
            const d2 = dist(d, pt);
            if (d2 < nearestDist) { nearestDist = d2; nearestIdx = i; }
          });
          
          if (nearestIdx >= 0) {
            // Add component to existing dot
            const def = getComponentDef(recognition.component);
            const params: Record<string, string | number | boolean | { x: number; y: number }> = {};
            def.inputs.forEach(p => { params[p.key] = p.default as string | number | boolean | { x: number; y: number }; });
            if (recognition.component.startsWith("projectile")) params.element = activeStroke.element;
            newDots[nearestIdx] = {
              ...newDots[nearestIdx],
              components: [...newDots[nearestIdx].components, { id: genId("comp"), type: recognition.component, params }]
            };
          } else if (newDots.length < MAX_DOTS) {
            // Create new dot
            newDots.push({
              id: genId("dot"),
              x: pt.x, y: pt.y, size: 22, event: "none",
              components: [{ id: genId("comp"), type: recognition.component, params: { element: activeStroke.element } }]
            });
          }
        });
        return { ...s, dots: newDots };
      });
    }
    
    setActiveStroke(null);
  }, [strokes, activeStroke, recognizeStroke]);

  const onContextMenu = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const canvas = e.currentTarget;
    const rect = canvas.getBoundingClientRect();
    const x = (e.clientX - rect.left) * CW / rect.width;
    const y = (e.clientY - rect.top) * CH / rect.height;
    for (let i = 0; i < spell.dots.length; i++) {
      if (dist({x,y}, spell.dots[i]) < Math.max(spell.dots[i].size, 20)) {
        if (spell.dots.length > 2) {
          setSpell(s => ({ ...s, dots: s.dots.filter((_, idx) => idx !== i) }));
        }
        return;
      }
    }
  }, [spell.dots]);

  // --- Actions ---
  const clearAll = useCallback(() => {
    setSpell(createUnifiedSpell(slot, spellName));
    setStrokes([]);
  }, [slot, spellName]);

  const resetExample = useCallback(() => {
    const example: UnifiedSpell = {
      id: String(genId("spell")), name: "Example Spell", slot,
      dots: [
        { id: genId("dot"), x: 380, y: 486, size: 22, event: "none", components: [{ id: genId("comp"), type: "trigger.onCast", params: {} }] },
        { id: genId("dot"), x: 300, y: 400, size: 28, event: "none", components: [{ id: genId("comp"), type: "projectile.spread", params: { count: 3, angle: 30, damage: 8, speed: 550, lifetime: 1.2, size: 7, element: "Fire" } }] },
        { id: genId("dot"), x: 250, y: 320, size: 30, event: "none", components: [{ id: genId("comp"), type: "aura.orbital", params: { count: 4, radius: 120, speed: 180, damage: 8, duration: 6, size: 10, element: "Earth" } }] },
      ],
      elements: ["Fire", "Earth"], createdAt: Date.now(), totalManaCost: 0,
    };
    example.totalManaCost = computeUnifiedSpellMana(example.dots);
    setSpell(example); setSpellName("Example Spell"); setStrokes([]);
  }, [slot]);

  const handleSave = useCallback(() => {
    const validation = validateUnifiedSpell({ ...spell, name: spellName, slot, elements: spell.dots.flatMap(d => d.components.map(c => c.params.element as ElementId).filter(Boolean)).filter((v,i,a)=>a.indexOf(v)===i), createdAt: Date.now(), totalManaCost: totalMana });
    if (!validation.valid) { setSaveNote(validation.errors.join(", ")); return; }
    const unifiedSpell: UnifiedSpell = { ...spell, name: spellName, slot, elements: spell.dots.flatMap(d => d.components.map(c => c.params.element as ElementId).filter(Boolean)).filter((v,i,a)=>a.indexOf(v)===i), createdAt: Date.now(), totalManaCost: totalMana };
    saveUnifiedSpell(unifiedSpell);
    const forgedSpell = convertUnifiedToForged(unifiedSpell);
    onSave(forgedSpell);
    setSaveNote(`Saved to slot ${slot}!`);
    force(n => n + 1);
  }, [spell, spellName, slot, totalMana, onSave]);

  const handleLoadLegacy = useCallback((legacy: ForgedSpell) => {
    const dots = convertLegacyDotsToUnified(legacy.dots, legacy.elements);
    const totalMana = computeUnifiedSpellMana(dots);
    const unifiedSpell: UnifiedSpell = {
      id: String(genId("spell")),
      name: legacy.name,
      slot: legacy.slot,
      dots,
      elements: legacy.elements,
      createdAt: legacy.createdAt,
      totalManaCost: totalMana,
    };
    setSpell(unifiedSpell); setSpellName(legacy.name); setSlot(legacy.slot); setStrokes([]);
  }, []);

  const handleLoadComponent = useCallback((unified: UnifiedSpell) => {
    setSpell(unified); setSpellName(unified.name); setSlot(unified.slot); setStrokes([]);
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
        // Ink level indicator
        if (currentElement === el.id) {
          ctx.fillStyle = el.color + "88"; ctx.beginPath(); ctx.arc(30, wy, 18 * (inkLevel/MAX_MANA), 0, Math.PI*2); ctx.fill();
        }
      });

      // Draw strokes (ghost preview)
      strokes.forEach(str => {
        const col = ELEMENT_DATA.find(e => e.id === str.element)?.color || "#a855f7";
        ctx.strokeStyle = col + "66"; ctx.lineWidth = 2; ctx.setLineDash(str.type === "trigger" ? [6,4] : []);
        ctx.beginPath(); ctx.moveTo(str.points[0].x, str.points[0].y);
        str.points.forEach(p => ctx.lineTo(p.x, p.y)); ctx.stroke(); ctx.setLineDash([]);
        // Type indicator
        const last = str.points[str.points.length-1];
        ctx.fillStyle = col; ctx.font = "10px system-ui"; ctx.textAlign = "center";
        ctx.fillText(str.type === "path" ? "→" : str.type === "aura" ? "⟳" : str.type === "trigger" ? "⚡" : "◆", last.x, last.y - 8);
      });

      // Active stroke preview
      if (activeStroke && activeStroke.points.length > 1) {
        const col = ELEMENT_DATA.find(e => e.id === activeStroke.element)?.color || "#a855f7";
        ctx.strokeStyle = col + "aa"; ctx.lineWidth = 3; ctx.lineCap = "round";
        ctx.beginPath(); ctx.moveTo(activeStroke.points[0].x, activeStroke.points[0].y);
        activeStroke.points.forEach(p => ctx.lineTo(p.x, p.y)); ctx.stroke();
      }

      // Draw dots
      spell.dots.forEach((dot, i) => {
        const isSel = i === selectedDot;
        const isHov = i === hoverDot && i !== selectedDot;
        const hasComp = dot.components.length > 0;
        
        // Connection lines between dots (path order)
        if (i > 0) {
          const prev = spell.dots[i-1];
          ctx.strokeStyle = hasComp ? "#d4af3766" : "#3a2f55"; ctx.lineWidth = hasComp ? 2 : 1; ctx.setLineDash([8,8]);
          ctx.beginPath(); ctx.moveTo(prev.x, prev.y); ctx.lineTo(dot.x, dot.y); ctx.stroke(); ctx.setLineDash([]);
        }
        
        // Dot
        ctx.fillStyle = isSel ? "#d4af37" : isHov ? "#d4af37aa" : hasComp ? "#d4af3744" : "#2a1e47";
        ctx.strokeStyle = isSel ? "#fff" : "#3a2f55"; ctx.lineWidth = isSel ? 3 : 2;
        ctx.beginPath(); ctx.arc(dot.x, dot.y, dot.size, 0, Math.PI*2); ctx.fill(); ctx.stroke();
        
        // Component count
        if (hasComp) {
          ctx.fillStyle = "#d4af37"; ctx.font = "bold 11px system-ui"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
          ctx.fillText(dot.components.length.toString(), dot.x, dot.y);
        }
        
        // Selection ring
        if (isSel) {
          ctx.strokeStyle = "#d4af37"; ctx.lineWidth = 2; ctx.setLineDash([4,4]);
          ctx.beginPath(); ctx.arc(dot.x, dot.y, dot.size + 6, 0, Math.PI*2); ctx.stroke(); ctx.setLineDash([]);
        }
      });

      // Active stroke indicator (cursor)
      if (activeStroke) {
        const col = ELEMENT_DATA.find(e => e.id === activeStroke.element)?.color || "#a855f7";
        const last = activeStroke.points[activeStroke.points.length-1];
        ctx.fillStyle = col; ctx.beginPath(); ctx.arc(last.x, last.y, 6, 0, Math.PI*2); ctx.fill();
        ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.5; ctx.stroke();
      }

      // Ink meter (top right)
      const meterX = CW - 40, meterY = 30, meterH = 120;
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
        // ... preview animation code (simplified)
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
  }, [active, selectedDot, hoverDot, activeStroke, strokes, showPreview, inkLevel, currentElement]);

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
                <kbd className="px-1.5 py-0.5 bg-[#161028] border border-[rgba(212,175,106,.3)] rounded mx-1">Draw</kbd> spell path · 
                <kbd className="px-1.5 py-0.5 bg-[#161028] border border-[rgba(212,175,106,.3)] rounded mx-1">Loop</kbd> aura · 
                <kbd className="px-1.5 py-0.5 bg-[#161028] border border-[rgba(212,175,106,.3)] rounded mx-1">Dash</kbd> trigger · 
                <kbd className="px-1.5 py-0.5 bg-[#161028] border border-[rgba(212,175,106,.3)] rounded mx-1">Thick</kbd> modifier
              </div>
              {/* Selected dot */}
              {selectedDot !== null && spell.dots[selectedDot] && (
                <div className="absolute z-10 flex items-center gap-1 bg-[#2d2148] border border-[#d4af6a] rounded-full pl-2 pr-1 py-0.5 shadow-lg" style={{ left: `${(spell.dots[selectedDot].x / CW) * 100}%`, top: `${(spell.dots[selectedDot].y / CH) * 100}%`, transform: 'translate(-50%,-140%)' }}>
                  <span className="text-[13px] font-extrabold text-[#d4af6a] leading-none">{spell.dots[selectedDot].size}</span>
                  <span className="text-[14px] leading-none">{spell.dots[selectedDot].components.length}c</span>
                  <button type="button" title="Delete dot" className="w-5 h-5 rounded-full bg-[#4a1616] text-white text-[11px] leading-none flex items-center justify-center" onClick={() => { if (spell.dots.length > 2) { setSpell(s => ({ ...s, dots: s.dots.filter((_, i) => i !== selectedDot) })); setSelectedDot(null); } }}>✕</button>
                </div>
              )}
            </div>
          </section>

          {/* Inspector / Controls */}
          <aside className="panel px-3 py-3 w-full lg:w-[320px] flex flex-col gap-3">
            {/* Element selector - Ink Wells (visual) */}
            <div className="text-center mb-2">
              <span className="text-[10px] font-bold tracking-[0.18em] text-[#a99bc9]">CURRENT INK</span>
              <div className="flex items-center justify-center gap-2 mt-1">
                {ELEMENT_DATA.map(el => (
                  <button key={el.id} type="button" aria-pressed={currentElement === el.id} onClick={() => setCurrentElement(el.id)} className={`flex items-center gap-1 px-3 py-1.5 rounded-lg border text-sm font-bold transition ${currentElement === el.id ? `bg-${el.color}22 border-${el.color} text-${el.color}` : 'border-[rgba(212,175,106,.3)] bg-[#161028] text-[#a99bc9] hover:border-[#d4af6a] hover:text-[#d4af6a]'}`}>
                    <span style={{ color: el.color }}>{el.emoji}</span> {el.name}
                  </button>
                ))}
              </div>
            </div>

            {/* Stroke grammar guide */}
            <div className="bg-[#161028] border border-[rgba(212,175,106,.2)] rounded-lg p-3 space-y-2 text-[11px] text-[#a99bc9]">
              <span className="font-bold text-[#d4af6a]">STROKE GRAMMAR</span>
              <div className="flex items-center gap-2 text-[10px]"><span className="w-16 h-2 rounded" style={{ background: "linear-gradient(to right, #ff6b35, #a855f7)" }}></span><span>Solid line = Projectile</span></div>
              <div className="flex items-center gap-2 text-[10px]"><span className="w-16 h-2 border-t-2 border-dashed" style={{ borderColor: "#a99bc9" }}></span><span>Dashed = Trigger</span></div>
              <div className="flex items-center gap-2 text-[10px]"><span className="w-16 h-4 rounded" style={{ background: "#a99bc9", opacity: 0.2 }}></span><span>Thick = Modifier</span></div>
              <div className="flex items-center gap-2 text-[10px]"><span style={{ color: "#d4af6a" }}>○</span><span>Loop = Aura</span></div>
            </div>

            {/* Selected dot inspector */}
            {selectedDot !== null && spell.dots[selectedDot] && (
              <div className="bg-[#161028] border border-[rgba(212,175,106,.3)] rounded-lg p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-[#d4af6a]">Dot {selectedDot + 1} · {spell.dots[selectedDot].components.length} components</span>
                  <button onClick={() => setSelectedDot(null)} className="text-[10px] text-[#ef4444] hover:text-white">✕</button>
                </div>
                {spell.dots[selectedDot].components.map((comp, ci) => {
                  const def = getComponentDef(comp.type);
                  return (
                    <div key={comp.id} className="bg-[#0d0a1a] border border-[rgba(212,175,106,.2)] rounded p-2 space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-[#d4af6a]">{def.name}</span>
                        <button onClick={() => { const dots = [...spell.dots]; dots[selectedDot].components.splice(ci, 1); setSpell({ ...spell, dots }); }} className="text-[10px] text-[#ef4444] hover:text-white">✕</button>
                      </div>
                      {def.inputs.slice(0, 3).map(p => (
                        <div key={p.key} className="space-y-1">
                          <label className="text-[10px] text-[#a99bc9]">{p.label}</label>
                          {p.type === "number" && (
                            <input type="range" min={p.min ?? 0} max={p.max ?? 100} step={p.step ?? 1} value={comp.params[p.key] as number ?? p.default} onChange={e => { const dots = [...spell.dots]; dots[selectedDot].components[ci] = { ...dots[selectedDot].components[ci], params: { ...dots[selectedDot].components[ci].params, [p.key]: Number(e.target.value) } }; setSpell({ ...spell, dots }); }} className="w-full accent-[#d4af37]" />
                          )}
                          {p.type === "boolean" && (
                            <label className="flex items-center gap-2 text-sm cursor-pointer">
                              <input type="checkbox" checked={comp.params[p.key] as boolean ?? p.default} onChange={e => { const dots = [...spell.dots]; dots[selectedDot].components[ci] = { ...dots[selectedDot].components[ci], params: { ...dots[selectedDot].components[ci].params, [p.key]: e.target.checked } }; setSpell({ ...spell, dots }); }} />
                              <span>Enabled</span>
                            </label>
                          )}
                          {p.type === "element" && (
                            <select value={comp.params[p.key] as string ?? p.default} onChange={e => { const dots = [...spell.dots]; dots[selectedDot].components[ci] = { ...dots[selectedDot].components[ci], params: { ...dots[selectedDot].components[ci].params, [p.key]: e.target.value } }; setSpell({ ...spell, dots }); }} className="w-full px-2 py-1 bg-[#0d0a1a] border border-[rgba(212,175,106,.3)] rounded text-white text-sm">
                              {ELEMENTS.map(el => <option key={el.id} value={el.id}>{el.emoji} {el.id}</option>)}
                            </select>
                          )}
                        </div>
                      ))}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Stats */}
            <div className="border-t border-[rgba(212,175,106,.2)] pt-3 space-y-2">
              <span className="text-[11px] font-bold tracking-[0.18em] text-[#a99bc9]">STATS</span>
              <div className="grid grid-cols-3 gap-2">
                <StatBox icon="⚔" val={Math.round(spell.dots.reduce((s, d) => s + d.components.filter(c => c.type.startsWith("projectile") || c.type.startsWith("aura")).reduce((sum, c) => sum + (c.params.damage as number || 0), 0), 0))} max={140} label="Damage" />
                <StatBox icon="💧" val={totalMana} max={50} label="Mana" warn={totalMana > 50} />
                <StatBox icon="⏱" val={Number((0.5 + totalMana * 0.05).toFixed(1))} max={4} label="CD" suffix="s" />
              </div>
            </div>

            {/* Actions */}
            <div className="border-t border-[rgba(212,175,106,.2)] pt-3 space-y-2">
              <div className="flex flex-wrap gap-1.5 justify-center">
                <button type="button" className="icon-btn" title="Preview" onClick={() => setShowPreview(true)} disabled={spell.dots.length < 2}>▶</button>
                <button type="button" className="icon-btn cast" title="Cast" onClick={() => { setShowPreview(true); setCastLog(prev => [...prev, slot].slice(-5)); }} disabled={spell.dots.length < 2}>🎯</button>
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
              <button type="button" className={`w-full whitespace-nowrap rounded-xl border border-[#ffe9a8] bg-gradient-to-b from-[#8a6416] to-[#5b3a12] px-5 py-2.5 text-sm font-bold text-white shadow-[0_0_18px_rgba(212,175,106,.45)] disabled:opacity-40 ${totalMana > 50 || !spellName.trim() || spell.dots.length < 2 ? 'opacity-40 cursor-not-allowed' : ''}`} title="Save to battle" onClick={handleSave} disabled={totalMana > 50 || !spellName.trim() || spell.dots.length < 2}>✦ Save to Battle</button>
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