import React, { useEffect, useMemo, useRef, useState } from 'react';
import SpellIcon from '../shared/SpellIcon';
import { SLOT_ORDER, computeSpellStats, type ForgedSpell, type ElementId, elColor } from '../shared/forgedSpell';
import { buildDense, pointAtDist, type DensePt, type DotEvent, type ForgeDot } from '../shared/path';
import { drawElementHead, drawElementImpact, drawForgedPath, drawMinePod, paletteFor, secondaryPalette } from '../shared/spellLook';

type ElId = ElementId;
type Dot = ForgeDot;
type Particle = { x: number; y: number; vx: number; vy: number; life: number; max: number; color: string; r: number; kind: string };
type FloatText = { x: number; y: number; text: string; life: number; color: string; size: number };
type CastProj = { id: number; dist: number; mode: 'fly' | 'homing' | 'done'; offsetX: number; kind: 'main' | 'child'; homingT: number; hx: number; hy: number; done: boolean; triggered: number[] };
type Impact = { el: ElId; x: number; y: number; start: number; bolts: { x: number; y: number }[][] };

const CW = 760, CH = 520, OX = 380, OY = 486, DX = 380, DY = 172;
const EVENT_ICON: Record<DotEvent, string> = { none: '○', split: '✦', mine: '💣', burst: '💥' };
const NEXT_EVENT: Record<DotEvent, DotEvent> = { none: 'split', split: 'mine', mine: 'burst', burst: 'none' };

function makeExample(): Dot[] {
  return [
    { id: 1, x: 380, y: 486, size: 12, event: 'none' },
    { id: 2, x: 312, y: 340, size: 18, event: 'split' },
    { id: 3, x: 410, y: 220, size: 32, event: 'burst' },
  ];
}

type DotsEditorProps = {
  canvasRef: React.RefObject<HTMLCanvasElement>;
  CW: number; CH: number;
  dots: Dot[]; setDots: React.Dispatch<React.SetStateAction<Dot[]>>;
  selectedId: number | null; setSelectedId: React.Dispatch<React.SetStateAction<number | null>>;
  hoverId: number | null; setHoverId: React.Dispatch<React.SetStateAction<number | null>>;
  elements: ElId[]; setElements: React.Dispatch<React.SetStateAction<ElId[]>>;
  spellName: string; setSpellName: React.Dispatch<React.SetStateAction<string>>;
  slot: number; setSlot: React.Dispatch<React.SetStateAction<number>>;
  saveNote: string; setSaveNote: React.Dispatch<React.SetStateAction<string>>;
  onPointerDown: (e: React.PointerEvent<HTMLCanvasElement>) => void;
  onPointerMove: (e: React.PointerEvent<HTMLCanvasElement>) => void;
  onPointerUp: (e: React.PointerEvent<HTMLCanvasElement>) => void;
  onContextMenu: (e: React.PointerEvent<HTMLCanvasElement>) => void;
  preview: () => void;
  doCast: () => void;
  clearDots: () => void;
  resetExample: () => void;
  saveSpell: () => void;
  loadSpell: (spell: ForgedSpell) => void;
  deleteSpell: (spell: ForgedSpell) => void;
  stats: ReturnType<typeof computeSpellStats>;
  castLog: number[];
  forced: ForgedSpell[];
  force: React.Dispatch<React.SetStateAction<number>>;
  forged: ForgedSpell[];
  dragRef: React.MutableRefObject<{ type: 'move' | 'resize'; id: number; startX: number; startY: number; startSize: number; moved: boolean } | null>;
  downEmptyRef: React.MutableRefObject<{ x: number; y: number } | null>;
  pendingRef: React.MutableRefObject<{ x: number; y: number; timer: ReturnType<typeof setTimeout> } | null>;
  previewRef: React.MutableRefObject<{ start: number; duration: number; playing: boolean } | null>;
  particlesRef: React.MutableRefObject<Particle[]>;
  floatsRef: React.MutableRefObject<FloatText[]>;
  impactsRef: React.MutableRefObject<Impact[]>;
  dummyRef: React.MutableRefObject<{ hp: number; max: number; flash: number; shake: number; lastHit: number; offX: number; offY: number; slowUntil: number; stunUntil: number }>;
  castRef: React.MutableRefObject<{ active: boolean; projs: CastProj[]; total: number; stats: { damage: number }; minePause: number; minePos: { x: number; y: number } | null; dense: DensePt[]; dotDists: { id: number; dist: number; dot: Dot }[] }>;
  projIdRef: React.MutableRefObject<number>;
  totalFloatRef: React.MutableRefObject<{ text: string; life: number } | null>;
  burnRef: React.MutableRefObject<{ ticks: number; next: number } | null>;
  dotIdRef: React.MutableRefObject<number>;
  selectedRef: React.MutableRefObject<number | null>;
  activeRef: React.MutableRefObject<boolean>;
};

export function DotsEditor(props: DotsEditorProps) {
  const { CW, CH, dots, setDots, selectedId, setSelectedId, hoverId, setHoverId,
    elements, setElements, spellName, setSpellName, slot, setSlot, saveNote, setSaveNote,
    onPointerDown, onPointerMove, onPointerUp, onContextMenu, preview, doCast, clearDots, resetExample,
    saveSpell, loadSpell, deleteSpell, stats, castLog, forged, force } = props;

  return (
    <>
      <main className="flex flex-col lg:grid lg:grid-cols-[60px_1fr_86px] gap-3 items-stretch">
        <nav className="panel px-2 py-2 flex lg:flex-col flex-row flex-wrap justify-center gap-2" aria-label="Elements">
          {(["Fire","Water","Earth","Air","Lightning","Arcane"] as ElId[]).map(id => {
            const emoji = id === "Fire" ? "🔥" : id === "Water" ? "💧" : id === "Earth" ? "🪨" : id === "Air" ? "🌪" : id === "Lightning" ? "⚡" : "✨";
            const on = elements.includes(id);
            return <button key={id} type="button" title={id} aria-label={id} aria-pressed={on} className={`el-btn ${on ? 'on' : ''}`} onClick={() => setElements(prev => { if (prev.includes(id)) return prev.length > 1 ? prev.filter(x => x !== id) : prev; return [...prev.slice(-1), id]; })}>{emoji}</button>;
          })}
        </nav>

        <section className="panel p-2 sm:p-3 min-w-0">
          <div className="relative rounded-2xl overflow-hidden border border-[rgba(212,175,106,.35)]">
            <canvas ref={props.canvasRef} width={CW} height={CH}
              onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp}
              onPointerLeave={() => { if (!props.dragRef.current) setHoverId(null); }}
              onContextMenu={onContextMenu}
            />
            {dots.find(d => d.id === selectedId) && (() => {
              const selectedDot = dots.find(d => d.id === selectedId)!;
              return (
                <div className="absolute z-10 flex items-center gap-1 bg-[#2d2148] border border-[#d4af6a] rounded-full pl-2 pr-1 py-0.5 shadow-lg" style={{ left: `${(selectedDot.x / CW) * 100}%`, top: `${(selectedDot.y / CH) * 100}%`, transform: 'translate(-50%,-140%)' }}>
                  <span className="text-[13px] font-extrabold text-[#d4af6a] leading-none">{selectedDot.size}</span>
                  <span className="text-[14px] leading-none">{EVENT_ICON[selectedDot.event]}</span>
                  <button type="button" title="Delete dot" aria-label="Delete dot" className="w-5 h-5 rounded-full bg-[#4a1616] text-white text-[11px] leading-none flex items-center justify-center" onClick={() => { if (dots.length <= 1) return; setDots(prev => prev.filter(d => d.id !== selectedDot.id)); if (props.selectedRef.current === selectedDot.id) setSelectedId(null); }}>✕</button>
                </div>
              );
            })()}
            {dots.find(d => d.id === hoverId && d.id !== selectedId) && (() => {
              const hoverDot = dots.find(d => d.id === hoverId && d.id !== selectedId)!;
              return (
                <div className="absolute z-10 bg-black/70 border border-[rgba(212,175,106,.5)] text-[#d4af6a] text-[12px] font-bold px-2 py-0.5 rounded-full pointer-events-none" style={{ left: `${(hoverDot.x / CW) * 100}%`, top: `${(hoverDot.y / CH) * 100}%`, transform: 'translate(-50%,-140%)' }}>
                  → {EVENT_ICON[NEXT_EVENT[hoverDot.event]]}
                </div>
              );
            })()}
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

      <div className="panel mt-3 px-3 py-3" aria-label="Save spell to battle">
        <div className="flex flex-wrap items-end justify-center gap-3">
          <label className="flex flex-col gap-1 text-[10px] font-bold tracking-[0.18em] text-[#a99bc9]">
            SPELL NAME
            <input value={spellName} maxLength={24} onChange={e => setSpellName(e.target.value)} placeholder="Name your spell" className="w-[190px] rounded-lg border border-[rgba(212,175,106,.5)] bg-[#1a1330] px-3 py-2 text-sm font-normal tracking-normal text-white outline-none focus:border-[#d4af6a]" />
          </label>
          <div className="flex flex-col gap-1 text-[10px] font-bold tracking-[0.18em] text-[#a99bc9]">
            BATTLE KEY
            <div className="flex flex-wrap gap-1">
              {SLOT_ORDER.map(k => (
                <button key={k} type="button" aria-pressed={slot === k} title={`Save to key ${k}`} onClick={() => setSlot(k)} className={`h-8 w-8 rounded-lg border text-[12px] font-bold ${slot === k ? 'border-[#d4af6a] bg-[#5b3a12] text-white' : 'border-[rgba(212,175,106,.35)] bg-[#241a3d] text-[#e9dcc0]'}`}>{k}</button>
              ))}
            </div>
          </div>
          <button type="button" className="whitespace-nowrap rounded-xl border border-[#ffe9a8] bg-gradient-to-b from-[#8a6416] to-[#5b3a12] px-5 py-2.5 text-sm font-bold text-white shadow-[0_0_18px_rgba(212,175,106,.45)] disabled:opacity-40" title="Save to battle" onClick={saveSpell} disabled={dots.length < 2 || !spellName.trim()}>✦ Save to Battle</button>
        </div>
        <p className="m-0 mt-2 text-center text-[11px] text-[#a99bc9]" aria-live="polite">{saveNote || 'Saving to a key that already holds a spell replaces it. Forged spells cast with keys 0–9 in battle.'}</p>

        <div className="mt-3 grid gap-1.5 sm:grid-cols-2">
          {SLOT_ORDER.map(k => {
            const saved = forged.find(f => f.slot === k);
            return (
              <div key={k} className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 ${saved ? 'border-[rgba(212,175,106,.55)] bg-[#221a42]' : 'border-[rgba(212,175,106,.18)] bg-[#161028]'}`}>
                <span className="flex h-7 w-7 flex-none items-center justify-center rounded-md bg-black/40 text-[12px] font-bold text-[#f5efff]">{k}</span>
                <SpellIcon slot={k} forged={saved ?? null} size={22} />
                <span className="min-w-0 flex-1 truncate text-[12px]">{saved ? saved.name : <em className="text-[#a99bc9] opacity-70">Preset slot</em>}</span>
                {saved && (
                  <>
                    <span className="text-[10px] text-[#a99bc9]">{saved.stats.damage} dmg</span>
                    <button type="button" className="rounded-md border border-[rgba(212,175,106,.45)] px-2 py-0.5 text-[11px] text-[#f5efff]" onClick={() => loadSpell(saved)}>Edit</button>
                    <button type="button" aria-label={`Delete ${saved.name}`} className="rounded-md border border-[#ef4444] bg-[#4a1616] px-1.5 py-0.5 text-[11px] text-white" onClick={() => deleteSpell(saved)}>✕</button>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}