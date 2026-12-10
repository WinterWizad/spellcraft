/**
 * Spell Painting - Multi-layer stroke parsing
 * 
 * Parses three drawing layers into unified spell data:
 * 1. Core Path → trajectory + form + base properties
 * 2. Behavior Overlays → splits, blasts, pierce, triggers, timing
 * 3. Property Strokes → width/speed/color profiles along path
 */

import type { UnifiedSpell, UnifiedDot, UnifiedComponent, ElementId } from "./unifiedSpell";
import { computeUnifiedSpellMana, createUnifiedSpell } from "./unifiedSpell";
import { getComponentDef, COMPONENT_REGISTRY, type ComponentType } from "./componentSpell";
import { buildDense, pointAtDist, type DensePt } from "./path";

/** Generate a unique id for strokes/components (string version). */
let paintIdCounter = 0;
export function paintGenId(prefix = "s"): string {
  return `${prefix}_${Date.now().toString(36)}_${(++paintIdCounter).toString(36)}`;
}

export type RawStroke = {
  id: string;
  points: { x: number; y: number; t: number }[];
  element: ElementId;
  layer: "core" | "overlay" | "property";
  strokeWidth: number;
  color: string;
};

export type ParsedSpell = {
  corePath: DensePt[];
  trajectory: { x: number; y: number; size: number; speed: number; element: ElementId }[];
  splits: { index: number; angle: number; count: number }[];
  blasts: { index: number; radius: number; type: "burst" | "nova" }[];
  pierce: { index: number; count: number }[];
  triggers: { index: number; type: "onHit" | "timed" | "proximity"; params: Record<string, unknown> }[];
  widthProfile: number[];
  speedProfile: number[];
  colorGradient: ElementId[];
  totalMana: number;
};

const MIN_POINTS = 3;
const SPLIT_BRANCH_ANGLE = 0.4;
const LOOP_THRESHOLD = 0.35;
const DOUBLE_BACK_DIST = 15;

const ELEMENT_DATA = [
  { id: "Fire", color: "#ff6b35", emoji: "🔥", name: "Fire" },
  { id: "Water", color: "#2f9dff", emoji: "💧", name: "Water" },
  { id: "Earth", color: "#a16207", emoji: "🪨", name: "Earth" },
  { id: "Air", color: "#67e8f9", emoji: "🌪", name: "Air" },
  { id: "Lightning", color: "#facc15", emoji: "⚡", name: "Lightning" },
  { id: "Arcane", color: "#b06bff", emoji: "✨", name: "Arcane" },
] as const;

function dist(a: {x:number,y:number}, b: {x:number,y:number}) { 
  return Math.hypot(a.x-b.x, a.y-b.y); 
}

function angle(a: {x:number,y:number}, b: {x:number,y:number}) { 
  return Math.atan2(b.y-a.y, b.x-a.x); 
}

function straightness(points: {x:number,y:number}[]): number {
  if (points.length < 2) return 1;
  const d = dist(points[0], points[points.length-1]);
  const pathLen = points.reduce((sum, p, i) => i>0 ? sum + dist(p, points[i-1]) : sum, 0);
  return pathLen > 0 ? d / pathLen : 1;
}

function curvature(points: {x:number,y:number}[]): number {
  if (points.length < 3) return 0;
  let totalCurve = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const a = angle(points[i-1], points[i]);
    const b = angle(points[i], points[i+1]);
    let diff = Math.abs(a - b);
    if (diff > Math.PI) diff = Math.PI * 2 - diff;
    totalCurve += diff;
  }
  return totalCurve / (points.length - 2);
}

function isLoop(points: {x:number,y:number}[]): boolean {
  const str = straightness(points);
  return str < 0.35 && dist(points[0], points[points.length-1]) < 80;
}

function isDoubleBack(points: {x:number,y:number}[], index: number): boolean {
  if (index < 2 || index >= points.length - 2) return false;
  const segLen = dist(points[index], points[index-1]);
  if (segLen < 15) return true;
  const a1 = angle(points[index-2], points[index-1]);
  const a2 = angle(points[index-1], points[index]);
  const diff = Math.abs(a1 - a2);
  return diff > Math.PI * 0.7;
}

function findBranches(corePoints: {x:number,y:number}[], overlayStrokes: RawStroke[]): { index: number; angle: number; count: number }[] {
  const splits: { index: number; angle: number; count: number }[] = [];
  
  for (const stroke of overlayStrokes) {
    if (stroke.layer !== "overlay") continue;
    
    for (const pt of stroke.points) {
      let nearestIdx = -1;
      let nearestDist = 30;
      corePoints.forEach((cp, i) => {
        const d = dist(cp, pt);
        if (d < nearestDist) { nearestDist = d; nearestIdx = i; }
      });
      
      if (nearestIdx >= 0 && nearestIdx < corePoints.length - 1) {
        const branchAngle = angle(stroke.points[0], stroke.points[stroke.points.length-1]);
        const coreAngle = angle(corePoints[nearestIdx], corePoints[nearestIdx+1]);
        const diff = Math.abs(branchAngle - coreAngle);
        
        if (diff > 0.5 && diff < Math.PI * 0.8) {
          const existing = splits.find(s => s.index === nearestIdx);
          if (existing) {
            existing.count++;
          } else {
            splits.push({ index: nearestIdx, angle: branchAngle, count: 2 });
          }
        }
      }
    }
  }
  
  return splits;
}

function findLoops(corePath: {x:number,y:number}[], overlayStrokes: RawStroke[]): { index: number; radius: number; type: "burst" | "nova" }[] {
  const blasts: { index: number; radius: number; type: "burst" | "nova" }[] = [];
  
  for (const stroke of overlayStrokes) {
    if (stroke.layer !== "overlay") continue;
    if (!isLoop(stroke.points)) continue;
    
    let nearestIdx = -1;
    let nearestDist = Infinity;
    stroke.points.forEach(pt => {
      corePath.forEach((cp, i) => {
        const d = dist(cp, pt);
        if (d < nearestDist) { nearestDist = d; nearestIdx = i; }
      });
    });
    
    if (nearestIdx >= 0) {
      const area = Math.abs(stroke.points.reduce((sum, p, i) => {
        const next = stroke.points[(i+1)%stroke.points.length];
        return sum + (p.x * next.y - next.x * p.y);
      }, 0) / 2);
      
      blasts.push({
        index: nearestIdx,
        radius: Math.max(50, Math.min(200, Math.sqrt(area / Math.PI) * 1.5)),
        type: area > 2000 ? "nova" : "burst"
      });
    }
  }
  
  return blasts;
}

function findDoubleBacks(corePath: {x:number,y:number}[], overlayStrokes: RawStroke[]): { index: number; count: number }[] {
  const pierce: { index: number; count: number }[] = [];
  
  for (let i = 2; i < corePath.length - 2; i++) {
    if (isDoubleBack(corePath, i)) {
      pierce.push({ index: i, count: 2 });
    }
  }
  
  for (const stroke of overlayStrokes) {
    if (stroke.layer !== "overlay") continue;
    if (stroke.points.length < 5) continue;
    
    const curves = curvature(stroke.points);
    if (curves > 2.5) {
      let nearestIdx = -1;
      let nearestDist = Infinity;
      stroke.points.forEach(pt => {
        corePath.forEach((cp, i) => {
          const d = dist(cp, pt);
          if (d < nearestDist) { nearestDist = d; nearestIdx = i; }
        });
      });
      if (nearestIdx >= 0) {
        const existing = pierce.find(p => p.index === nearestIdx);
        if (existing) existing.count++;
        else pierce.push({ index: nearestIdx, count: 2 });
      }
    }
  }
  
  return pierce;
}

function findTriggers(corePath: {x:number,y:number}[], overlayStrokes: RawStroke[]): { index: number; type: "onHit" | "timed" | "proximity"; params: Record<string, unknown> }[] {
  const triggers: { index: number; type: "onHit" | "timed" | "proximity"; params: Record<string, unknown> }[] = [];
  
  for (const stroke of overlayStrokes) {
    if (stroke.layer !== "overlay") continue;
    
    if (stroke.points.length < 5 && stroke.points.length >= 2) {
      const pathLen = stroke.points.reduce((sum, p, i) => i>0 ? sum + dist(p, stroke.points[i-1]) : sum, 0);
      if (pathLen < 20) {
        let nearestIdx = -1;
        let nearestDist = Infinity;
        stroke.points.forEach(pt => {
          corePath.forEach((cp, i) => {
            const d = dist(cp, pt);
            if (d < nearestDist) { nearestDist = d; nearestIdx = i; }
          });
        });
        
        if (nearestIdx >= 0) {
          triggers.push({ index: nearestIdx, type: "onHit", params: { chance: 1 } });
        }
      }
    }
  }
  
  return triggers;
}

function extractProfiles(corePath: {x:number,y:number}[], propertyStrokes: RawStroke[]) {
  const widthProfile: number[] = new Array(corePath.length).fill(1);
  const speedProfile: number[] = new Array(corePath.length).fill(1);
  const colorGradient: ElementId[] = new Array(corePath.length).fill("Fire");
  
  for (const stroke of propertyStrokes) {
    if (stroke.layer !== "property") continue;
    
    stroke.points.forEach(pt => {
      let nearestIdx = -1;
      let nearestDist = Infinity;
      corePath.forEach((cp, i) => {
        const d = dist(cp, pt);
        if (d < nearestDist) { nearestDist = d; nearestIdx = i; }
      });
      
      if (nearestIdx >= 0) {
        widthProfile[nearestIdx] = Math.max(0.3, Math.min(3, stroke.strokeWidth / 4));
        speedProfile[nearestIdx] = Math.max(0.5, Math.min(2, 1 / Math.max(0.5, stroke.strokeWidth / 8)));
        
        const element = ELEMENT_DATA.reduce((closest, el) => {
          const d1 = colorDist(stroke.color, el.color);
          const d2 = colorDist(stroke.color, closest.color);
          return d1 < d2 ? el : closest;
        }, ELEMENT_DATA[0]).id;
        colorGradient[nearestIdx] = element;
      }
    });
  }
  
  return {
    width: smoothProfile(widthProfile),
    speed: smoothProfile(speedProfile),
    color: colorGradient
  };
}

function colorDist(c1: string, c2: string): number {
  const r1 = parseInt(c1.slice(1,3), 16), g1 = parseInt(c1.slice(3,5), 16), b1 = parseInt(c1.slice(5,7), 16);
  const r2 = parseInt(c2.slice(1,3), 16), g2 = parseInt(c2.slice(3,5), 16), b2 = parseInt(c2.slice(5,7), 16);
  return Math.sqrt((r1-r2)**2 + (g1-g2)**2 + (b1-b2)**2);
}

function smoothProfile(profile: number[]): number[] {
  const result = [...profile];
  for (let i = 1; i < profile.length - 1; i++) {
    result[i] = (profile[i-1] + profile[i] * 2 + profile[i+1]) / 4;
  }
  return result;
}

/**
 * Build dense path from raw points
 */
function buildDenseFromPoints(points: {x:number,y:number}[]): DensePt[] {
  if (points.length < 2) return [];
  
  const dense: DensePt[] = [];
  const totalSegments = 60;
  const totalLen = points.reduce((sum, p, i) => i>0 ? sum + dist(p, points[i-1]) : sum, 0);
  const segmentLen = totalLen / totalSegments;
  
  let accumulated = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i-1];
    const b = points[i];
    const segLen = dist(a, b);
    const segments = Math.max(1, Math.round(segLen / segmentLen));
    
    for (let s = 0; s <= segments; s++) {
      const t = s / segments;
      const x = a.x + (b.x - a.x) * t;
      const y = a.y + (b.y - a.y) * t;
      const d = accumulated + segLen * t;
      dense.push({
        x, y,
        size: 10,
        seg: dense.length,
        dist: d
      });
    }
    accumulated += segLen;
  }
  
  return dense;
}

/**
 * Main entry: parse three drawing layers into spell data
 */
export function parseSpellPainting(
  coreStroke: RawStroke | null,
  overlayStrokes: RawStroke[],
  propertyStrokes: RawStroke[]
): ParsedSpell | null {
  if (!coreStroke || coreStroke.points.length < 3) return null;
  
  const corePoints = coreStroke.points;
  const coreDense = buildDenseFromPoints(corePoints);
  
  const str = straightness(corePoints);
  const curv = curvature(corePoints);
  const isLoopPath = isLoop(corePoints);
  
  let baseForm: ComponentType = "projectile.bullet";
  if (isLoopPath) baseForm = "aura.nova";
  else if (curv > 1.5) baseForm = "projectile.homing";
  else if (curv > 0.8) baseForm = "projectile.spread";
  else if (str < 0.7) baseForm = "projectile.orb";
  
  const trajectory = coreDense.map((pt, i) => ({
    x: pt.x,
    y: pt.y,
    size: Math.max(4, Math.min(40, pt.size || 10)),
    speed: 600,
    element: coreStroke.element
  }));
  
  const splits = findBranches(corePoints, overlayStrokes);
  const blasts = findLoops(coreDense.map(p => ({x:p.x, y:p.y})), overlayStrokes);
  const pierce = findDoubleBacks(coreDense.map(p => ({x:p.x, y:p.y})), overlayStrokes);
  const triggers = findTriggers(coreDense.map(p => ({x:p.x, y:p.y})), overlayStrokes);
  
  const { width, speed, color } = extractProfiles(coreDense.map(p => ({x:p.x, y:p.y})), propertyStrokes);
  
  trajectory.forEach((t, i) => {
    t.size = Math.round(t.size * (width[i] || 1));
    t.speed = Math.round(t.speed * (speed[i] || 1));
    if (color[i]) t.element = color[i];
  });
  
  let compIdCounter = 0;
  const nextCompId = () => ++compIdCounter;
  
  const dots: UnifiedDot[] = trajectory.map((t, i) => ({
    id: i + 1,
    x: t.x,
    y: t.y,
    size: t.size,
    event: "none" as const,
    components: [] as UnifiedComponent[]
  }));
  
  splits.forEach((s, idx) => {
    const dotIdx = Math.min(s.index, dots.length - 1);
    dots[dotIdx].components.push({
      id: nextCompId(),
      type: "projectile.spread",
      params: { count: s.count, angle: SPLIT_BRANCH_ANGLE, damage: 8, speed: 550, lifetime: 1.2, size: 7, element: trajectory[s.index]?.element || "Fire" }
    });
  });
  
  blasts.forEach((b, idx) => {
    const dotIdx = Math.min(b.index, dots.length - 1);
    dots[dotIdx].components.push({
      id: nextCompId(),
      type: b.type === "nova" ? "aura.nova" : "aura.field",
      params: { maxRadius: b.radius, speed: 400, damage: 18, thickness: 20, element: trajectory[b.index]?.element || "Arcane" }
    });
  });
  
  pierce.forEach((p, idx) => {
    const dotIdx = Math.min(p.index, dots.length - 1);
    dots[dotIdx].components.push({
      id: nextCompId(),
      type: "modifier.pierce",
      params: { count: p.count }
    });
  });
  
  triggers.forEach((t, idx) => {
    const dotIdx = Math.min(t.index, dots.length - 1);
    dots[dotIdx].components.push({
      id: nextCompId(),
      type: `trigger.${t.type}`,
      params: t.params as Record<string, string | number | boolean | { x: number; y: number }>
    });
  });
  
  const tempSpell = createUnifiedSpell(1, "temp");
  tempSpell.dots = dots;
  const totalMana = computeUnifiedSpellMana(tempSpell.dots);
  
  return {
    corePath: coreDense,
    trajectory,
    splits,
    blasts,
    pierce,
    triggers,
    widthProfile: width,
    speedProfile: speed,
    colorGradient: color,
    totalMana
  };
}

export function parsedToUnifiedSpell(parsed: ParsedSpell, name: string, slot: number): UnifiedSpell {
  const dots: UnifiedDot[] = parsed.trajectory.map((t, i) => ({
    id: i + 1,
    x: t.x,
    y: t.y,
    size: t.size,
    event: "none" as const,
    components: [] as UnifiedComponent[]
  }));
  
  let compIdCounter2 = 0;
  const nextCompId2 = () => ++compIdCounter2;
  
  parsed.splits.forEach((s, idx) => {
    const dotIdx = Math.min(s.index, dots.length - 1);
    dots[dotIdx].components.push({
      id: nextCompId2(),
      type: "projectile.spread",
      params: { count: s.count, angle: SPLIT_BRANCH_ANGLE, damage: 8, speed: 550, lifetime: 1.2, size: 7, element: parsed.trajectory[s.index]?.element || "Fire" }
    });
  });
  
  parsed.blasts.forEach((b, idx) => {
    const dotIdx = Math.min(b.index, dots.length - 1);
    dots[dotIdx].components.push({
      id: nextCompId2(),
      type: b.type === "nova" ? "aura.nova" : "aura.field",
      params: { maxRadius: b.radius, speed: 400, damage: 18, thickness: 20, element: parsed.trajectory[b.index]?.element || "Arcane" }
    });
  });
  
  parsed.pierce.forEach((p, idx) => {
    const dotIdx = Math.min(p.index, dots.length - 1);
    dots[dotIdx].components.push({
      id: nextCompId2(),
      type: "modifier.pierce",
      params: { count: p.count }
    });
  });
  
  parsed.triggers.forEach((t, idx) => {
    const dotIdx = Math.min(t.index, dots.length - 1);
    dots[dotIdx].components.push({
      id: nextCompId2(),
      type: `trigger.${t.type}`,
      params: t.params as Record<string, string | number | boolean | { x: number; y: number }>
    });
  });
  
  const spell = createUnifiedSpell(1, name);
  spell.dots = dots;
  spell.totalManaCost = parsed.totalMana;
  
  return spell;
}