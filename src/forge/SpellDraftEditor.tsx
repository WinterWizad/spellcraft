import React, { useState, useRef, useEffect, useCallback } from "react";
import type { ForgeDot, DotEvent, UnifiedDot, UnifiedComponent, ElementId, UnifiedSpell } from "../shared/unifiedSpell";
import type { ComponentType, ComponentDef, ComponentParam } from "../shared/componentSpell";
import { genId, createUnifiedSpell, computeUnifiedSpellMana, validateUnifiedSpell } from "../shared/unifiedSpell";
import { COMPONENT_REGISTRY, getComponentDef } from "../shared/componentSpell";
import { buildDense, pointAtDist, type DensePt } from "../shared/path";

// Local copy of elements since ELEMENTS isn't exported from componentSpell
const ELEMENTS: readonly ElementId[] = ["Fire", "Water", "Earth", "Air", "Lightning", "Arcane"] as const;

const ELEMENT_COLORS: Record<ElementId, string> = {
  Fire: "#ff6b35",
  Water: "#2f9dff",
  Earth: "#4fae35",
  Air: "#67e8f9",
  Lightning: "#facc15",
  Arcane: "#b06b55",
};

const LAYER_INFO = [
  { key: "Q", label: "Core Path", color: "#ff6b35", desc: "Main trajectory the spell follows" },
  { key: "W", label: "Behavior", color: "#2f9dff", desc: "Splits, loops, bursts, triggers" },
  { key: "E", label: "Properties", color: "#facc15", desc: "Width, speed, color profiles" },
];

type DraftMode = "core" | "overlay" | "property";

interface DraftState {
  dots: UnifiedDot[];
  selectedDot: number | null;
  mode: DraftMode;
  name: string;
  description: string;
  tags: string[];
  slot: number;
}

const INITIAL_STATE: DraftState = {
  dots: [
    {
      id: genId("dot"),
      x: 380,
      y: 486,
      size: 22,
      event: "none",
      components: [],
    },
  ],
  selectedDot: 0,
  mode: "core",
  name: "",
  description: "",
  tags: [],
  slot: 4,
};

// Helper function to render a single input parameter
function renderInputParam(
  input: ComponentParam,
  comp: UnifiedComponent,
  ci: number,
  updateComponentParam: (dotId: number, compIndex: number, key: string, value: any) => void,
  selectedDot: number,
  ELEMENTS: readonly ElementId[],
  COMPONENT_REGISTRY: Record<ComponentType, ComponentDef>
) {
  // Note: ComponentParam type from componentSpell has `type: ParamType` where ParamType = "number" | "vector2" | "element" | "boolean" | "componentRef"
  const paramValue = comp.params[input.key];
  const stringValue = paramValue === true ? "true" : paramValue === false ? "false" : String(paramValue ?? "");
  let inputElement: React.ReactNode;
  if (input.type === "boolean") {
    inputElement = (
      <input type="checkbox" checked={comp.params[input.key] === true} onChange={e => updateComponentParam(selectedDot, ci, input.key, e.target.checked)} />
    );
  } else if (input.type === "element") {
    inputElement = (
      <select value={stringValue} onChange={e => updateComponentParam(selectedDot, ci, input.key, e.target.value)} className="flex-1 bg-[#1a1330] border border-[rgba(212,175,106,.3)] rounded px-2 py-1 text-[10px] text-white outline-none">
        {ELEMENTS.map(el => <option key={el} value={el}>{el}</option>)}
      </select>
    );
  } else if (input.type === "componentRef") {
    inputElement = (
      <select value={stringValue} onChange={e => updateComponentParam(selectedDot, ci, input.key, e.target.value)} className="flex-1 bg-[#1a1330] border border-[rgba(212,175,106,.3)] rounded px-2 py-1 text-[10px] text-white outline-none">
        {Object.keys(COMPONENT_REGISTRY).map(key => <option key={key} value={key}>{key}</option>)}
      </select>
    );
  } else {
    inputElement = (
      <input type="text" value={stringValue} onChange={e => updateComponentParam(selectedDot, ci, input.key, e.target.value)} className="flex-1 bg-[#1a1330] border border-[rgba(212,175,106,.3)] rounded px-2 py-1 text-[10px] text-white outline-none" />
    );
  }
  return (
    <div key={input.key} className="flex gap-2">
      <label className="text-[9px] text-[#a99bc9] min-w-[60px]">{input.key}</label>
      {inputElement}
    </div>
  );
}

// Helper function to render a component's inputs
function renderComponentInputs(
  comp: UnifiedComponent,
  ci: number,
  selectedDot: number,
  def: ComponentDef,
  updateComponentParam: (dotId: number, compIndex: number, key: string, value: any) => void,
  removeComponent: (dotId: number, compIndex: number) => void,
  ELEMENTS: readonly ElementId[],
  COMPONENT_REGISTRY: Record<ComponentType, ComponentDef>
) {
  return (
    <div key={comp.id} className="bg-[#1a1330] border border-[rgba(212,175,106,.2)] rounded p-2">
      <div className="flex justify-between items-center mb-1">
        <span className="font-bold text-[10px] text-[#d4af6a]">{def?.name || comp.type}</span>
        <span className="text-[9px] text-[#6b6b6b]">{def?.category || "?"}</span>
        <button onClick={() => removeComponent(selectedDot, ci)} className="text-[10px] text-[#ff6b35] hover:text-[#ff3b30]">×</button>
      </div>
      <div className="space-y-1">
        {def?.inputs.map(input => renderInputParam(input, comp, ci, updateComponentParam, selectedDot, ELEMENTS, COMPONENT_REGISTRY))}
      </div>
    </div>
  );
}

// Helper function to render the component list
function renderComponentList(
  selectedDot: UnifiedDot | null,
  state: DraftState,
  getComponentDef: (type: ComponentType) => ComponentDef,
  updateComponentParam: (dotId: number, compIndex: number, key: string, value: any) => void,
  removeComponent: (dotId: number, compIndex: number) => void,
  ELEMENTS: readonly ElementId[],
  COMPONENT_REGISTRY: Record<ComponentType, ComponentDef>
) {
  if (!selectedDot || selectedDot.components.length === 0) {
    return <p className="text-[10px] text-[#6b6b6b]">No components attached. Click + to add.</p>;
  }
  return (
    <div className="space-y-1">
      {selectedDot.components.map((comp, ci) => {
        const def = getComponentDef(comp.type);
        return renderComponentInputs(comp, ci, state.selectedDot!, def, updateComponentParam, removeComponent, ELEMENTS, COMPONENT_REGISTRY);
      })}
    </div>
  );
}

// Helper function to render the component picker modal
function renderComponentPickerModal(
  showComponentPicker: { dotId: number; x: number; y: number } | null,
  state: DraftState,
  addComponent: (dotId: number, componentType: string) => void,
  setShowComponentPicker: (value: { dotId: number; x: number; y: number } | null) => void,
  COMPONENT_REGISTRY: Record<ComponentType, ComponentDef>
) {
  if (!showComponentPicker) return null;
  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-[#161028] border border-[rgba(212,175,106,.3)] rounded-lg p-4 w-[400px] max-h-[80vh] overflow-y-auto">
        <h3 className="font-bold text-[#d4af6a] mb-3">ADD COMPONENT TO DOT #{state.selectedDot}</h3>
        <div className="space-y-1 max-h-[60vh] overflow-y-auto">
          {Object.entries(COMPONENT_REGISTRY).map(([key, def]) => (
            <button
              key={key}
              onClick={() => addComponent(showComponentPicker.dotId, key)}
              className="w-full text-left p-2 rounded border border-[rgba(212,175,106,.2)] hover:border-[#d4af6a] hover:bg-[#2a2240] transition-colors"
            >
              <div className="font-bold text-[11px] text-[#d4af6a]">{def.name}</div>
              <div className="text-[9px] text-[#a99bc9]">{def.category} • {def.baseManaCost} mana</div>
              <div className="text-[9px] text-[#6b6b6b]">{def.description}</div>
            </button>
          ))}
        </div>
        <button onClick={() => setShowComponentPicker(null)} className="mt-3 w-full px-3 py-2 bg-[#2a2240] border border-[rgba(212,175,106,.2)] rounded text-[10px] text-[#a99bc9] hover:bg-[#3a3050]">
          Cancel
        </button>
      </div>
    </div>
  );
}

export function SpellDraftEditor({ onSave, onClose }: { onSave: (draft: any) => void; onClose: () => void }) {
  const [state, setState] = useState<DraftState>(INITIAL_STATE);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [lastPoint, setLastPoint] = useState<{ x: number; y: number } | null>(null);
  const [showComponentPicker, setShowComponentPicker] = useState<{ dotId: number; x: number; y: number } | null>(null);
  const [showPalette, setShowPalette] = useState(false);

  const getCanvas = () => canvasRef.current;

  const draw = useCallback(() => {
    const canvas = getCanvas();
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const { dots, selectedDot, mode } = state;
    const dense = buildDense(dots.map(d => ({ ...d, event: d.event })));

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Draw grid
    ctx.strokeStyle = "rgba(212,175,106,0.08)";
    ctx.lineWidth = 1;
    for (let x = 0; x < canvas.width; x += 40) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, canvas.height); ctx.stroke();
    }
    for (let y = 0; y < canvas.height; y += 40) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(canvas.width, y); ctx.stroke();
    }

    // Draw path
    if (dense.length > 1) {
      ctx.strokeStyle = "rgba(212,175,106,0.3)";
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 8]);
      ctx.beginPath();
      ctx.moveTo(dense[0].x, dense[0].y);
      for (let i = 1; i < dense.length; i++) ctx.lineTo(dense[i].x, dense[i].y);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Draw dots
    dots.forEach((dot, i) => {
      const isSelected = i === selectedDot;
      const layerColor = LAYER_INFO.find(l => l.key === (mode === "core" ? "Q" : mode === "overlay" ? "W" : "E"))?.color || "#d4af6a";
      
      // Dot circle
      ctx.beginPath();
      ctx.arc(dot.x, dot.y, dot.size, 0, Math.PI * 2);
      ctx.fillStyle = isSelected ? layerColor : "rgba(212,175,106,0.2)";
      ctx.fill();
      ctx.strokeStyle = isSelected ? "#fff" : "rgba(212,175,106,0.5)";
      ctx.lineWidth = isSelected ? 3 : 2;
      ctx.stroke();

      // Element color indicator
      if (dot.components.length > 0) {
        const elements = new Set(dot.components.map(c => {
          const def = getComponentDef(c.type);
          return c.params.element || def?.inputs.find(i => i.key === "element")?.default || "Fire";
        }));
        Array.from(elements).forEach((el, idx) => {
          const color = ELEMENT_COLORS[el as ElementId] || "#d4af6a";
          const angle = (idx / elements.size) * Math.PI * 2;
          const rx = dot.x + Math.cos(angle) * (dot.size + 4);
          const ry = dot.y + Math.sin(angle) * (dot.size + 4);
          ctx.beginPath();
          ctx.arc(rx, ry, 5, 0, Math.PI * 2);
          ctx.fillStyle = color;
          ctx.fill();
        });
      }

      // Dot index
      ctx.fillStyle = isSelected ? "#fff" : "rgba(212,175,106,0.7)";
      ctx.font = "10px monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(i), dot.x, dot.y);
    });

    // Selected dot details
    if (selectedDot !== null) {
      const dot = dots[selectedDot];
      if (dot) {
        ctx.strokeStyle = "rgba(212,175,106,0.5)";
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.arc(dot.x, dot.y, dot.size + 8, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
  }, [state]);

  useEffect(() => {
    const canvas = getCanvas();
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      canvas.width = rect.width;
      canvas.height = rect.height;
      draw();
    };
    resize();
    window.addEventListener("resize", resize);
    draw();

    return () => window.removeEventListener("resize", resize);
  }, [draw]);

  const getMousePos = (e: React.MouseEvent) => {
    const canvas = getCanvas();
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    const pos = getMousePos(e);
    if (!pos) return;

    // Check if clicking on a dot
    const { dots, selectedDot } = state;
    for (let i = 0; i < dots.length; i++) {
      const dot = dots[i];
      if (Math.hypot(pos.x - dot.x, pos.y - dot.y) <= dot.size + 4) {
        setState(s => ({ ...s, selectedDot: i }));
        return;
      }
    }

    // Start drawing on current layer
    setIsDrawing(true);
    setLastPoint(pos);
    setState(s => ({
      ...s,
      dots: [...s.dots, {
        id: genId("dot"),
        x: pos.x,
        y: pos.y,
        size: 22,
        event: "none",
        components: [],
      }],
      selectedDot: s.dots.length,
    }));
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDrawing) return;
    const pos = getMousePos(e);
    if (!pos || !lastPoint) return;

    const { dots, selectedDot, mode } = state;
    if (selectedDot === null || selectedDot >= dots.length) return;

    const newDot: UnifiedDot = {
      id: genId("dot"),
      x: pos.x,
      y: pos.y,
      size: 22,
      event: "none",
      components: [],
    };

    setState(s => {
      const newDots = [...s.dots];
      newDots.push(newDot);
      return { ...s, dots: newDots, selectedDot: newDots.length - 1 };
    });
    setLastPoint(pos);
  };

  const handleMouseUp = () => {
    setIsDrawing(false);
    setLastPoint(null);
  };

  const addComponent = (dotId: number, componentType: string) => {
    const def = getComponentDef(componentType as ComponentType);
    const params: Record<string, any> = {};
    def.inputs.forEach(p => { params[p.key] = p.default; });

    const newComp: UnifiedComponent = {
      id: genId("comp"),
      type: componentType as ComponentType,
      params,
    };

    const nextDots = state.dots.map((d, i) => i === dotId
      ? { ...d, components: [...d.components, newComp] }
      : d
    );
    setState({ ...state, dots: nextDots });
    setShowComponentPicker(null);
  };

  const removeComponent = (dotId: number, compIndex: number) => {
    const nextDots = state.dots.map((d, i) => i === dotId
      ? { ...d, components: d.components.filter((_, i) => i !== compIndex) }
      : d
    );
    setState({ ...state, dots: nextDots });
  };

  const updateComponentParam = (dotId: number, compIndex: number, key: string, value: any) => {
    const nextDots = state.dots.map((d, i) => i === dotId
      ? { ...d, components: d.components.map((c, i) => i === compIndex ? { ...c, params: { ...c.params, [key]: value } } : c) }
      : d
    );
    setState({ ...state, dots: nextDots });
  };

  const removeDot = (index: number) => {
    if (state.dots.length <= 1) return;
    const nextDots = state.dots.filter((_, i) => i !== index);
    let nextSelected = state.selectedDot;
    if (state.selectedDot !== null) {
      if (state.selectedDot > index) nextSelected = state.selectedDot - 1;
      else if (state.selectedDot === index) nextSelected = null;
    }
    setState({ ...state, dots: nextDots, selectedDot: nextSelected });
  };

  const setMode = (mode: DraftMode) => setState(s => ({ ...s, mode }));

  const handleSave = () => {
    const { dots, name, description, tags, slot } = state;
    if (dots.length < 2) { alert("Spell needs at least 2 dots"); return; }
    if (!name.trim()) { alert("Spell needs a name"); return; }

    const spell: UnifiedSpell = {
      id: String(genId("spell")),
      name,
      slot,
      dots,
      elements: [...ELEMENTS],
      createdAt: Date.now(),
      totalManaCost: computeUnifiedSpellMana(dots),
    };

    const validation = validateUnifiedSpell(spell);
    if (!validation.valid) {
      alert("Invalid spell: " + validation.errors.join(", "));
      return;
    }

    onSave(spell);
  };

  const selectedDot = state.selectedDot !== null ? state.dots[state.selectedDot] : null;

  return (
    <div className="flex h-full bg-[#1a1330] text-white font-mono">
      {/* Left panel - Canvas */}
      <div className="flex-1 relative overflow-hidden">
        <canvas
          ref={canvasRef}
          width={960}
          height={600}
          className="absolute inset-0"
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
        />
        <div className="absolute top-3 left-3 flex gap-2">
          <button className="px-2 py-1 bg-[#2a2240] border border-[#4b3a16] rounded text-[10px] hover:bg-[#3a3050]"
            onClick={() => setMode("core")}>
            Q - Core
          </button>
          <button className="px-2 py-1 bg-[#2a2240] border border-[#4b3a16] rounded text-[10px] hover:bg-[#3a3050]"
            onClick={() => setMode("overlay")}>
            W - Behavior
          </button>
          <button className="px-2 py-1 bg-[#2a2240] border border-[#4b3a16] rounded text-[10px] hover:bg-[#3a3050]"
            onClick={() => setMode("property")}>
            E - Property
          </button>
        </div>
        <div className="absolute bottom-3 left-3 text-[10px] text-[#a99bc9]">
          Click to place dots • Drag to draw • Click dot to select • Right-click to delete
        </div>
        <div className="absolute bottom-3 right-3 text-[10px] text-[#a99bc9]">
          Mode: {state.mode.toUpperCase()}
        </div>
      </div>

      {/* Right panel - Inspector */}
      <div className="w-[320px] border-l border-[rgba(212,175,106,.2)] bg-[#161028] flex flex-col overflow-y-auto">
        <div className="p-3 border-b border-[rgba(212,175,106,.2)]">
          <h2 className="font-bold text-[#d4af6a] text-sm">SPELL DRAFT</h2>
        </div>

        <div className="p-3 space-y-3 border-b border-[rgba(212,175,106,.2)]">
          <label className="flex flex-col gap-1 text-[10px] font-bold tracking-[0.18em] text-[#a99bc9]">
            SPELL NAME
            <input value={state.name} maxLength={24} onChange={e => setState(s => ({ ...s, name: e.target.value }))}
              placeholder="Name your spell" className="w-full rounded-lg border border-[rgba(212,175,106,.5)] bg-[#1a1330] px-3 py-2 text-sm font-normal tracking-normal text-white outline-none focus:border-[#d4af6a]" />
          </label>
          <label className="flex flex-col gap-1 text-[10px] font-bold tracking-[0.18em] text-[#a99bc9]">
            DESCRIPTION
            <textarea value={state.description} onChange={e => setState(s => ({ ...s, description: e.target.value }))}
              placeholder="Describe the spell behavior..." className="w-full rounded-lg border border-[rgba(212,175,106,.5)] bg-[#1a1330] px-3 py-2 text-sm font-normal tracking-normal text-white outline-none focus:border-[#d4af6a] resize-none" rows={3} />
          </label>
          <label className="flex flex-col gap-1 text-[10px] font-bold tracking-[0.18em] text-[#a99bc9]">
            TAGS (comma separated)
            <input value={state.tags.join(", ")} onChange={e => setState(s => ({ ...s, tags: e.target.value.split(",").map(t => t.trim()).filter(Boolean) }))}
              placeholder="Add tags..." className="w-full rounded-lg border border-[rgba(212,175,106,.5)] bg-[#1a1330] px-3 py-2 text-sm font-normal tracking-normal text-white outline-none focus:border-[#d4af6a]" />
          </label>
          <label className="flex flex-col gap-1 text-[10px] font-bold tracking-[0.18em] text-[#a99bc9]">
            SLOT (0-9)
            <input type="number" min="0" max="9" value={state.slot} onChange={e => setState(s => ({ ...s, slot: parseInt(e.target.value) || 0 }))}
              className="w-full rounded-lg border border-[rgba(212,175,106,.5)] bg-[#1a1330] px-3 py-2 text-sm font-normal tracking-normal text-white outline-none focus:border-[#d4af6a]" />
          </label>
        </div>

        <div className="p-3 space-y-3">
          <div className="flex justify-between items-center">
            <span className="font-bold text-[#d4af6a] text-sm">DOTS ({state.dots.length})</span>
            <span className="text-[10px] text-[#a99bc9]">Total mana: {computeUnifiedSpellMana(state.dots)}</span>
          </div>
          <div className="max-h-[200px] overflow-y-auto space-y-1">
            {state.dots.map((dot, i) => (
              <button
                key={dot.id}
                onClick={() => setState(s => ({ ...s, selectedDot: i }))}
                className={`w-full text-left p-2 rounded text-[11px] transition-colors ${
                  state.selectedDot === i
                    ? "bg-[#2a2240] border border-[#d4af6a] text-[#d4af6a]"
                    : "bg-[#1a1330] border border-[rgba(212,175,106,.1)] text-[#a99bc9] hover:bg-[#2a2240]"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span>#{i} ({dot.x}, {dot.y})</span>
                  <button onClick={e => { e.stopPropagation(); removeDot(i); }} className="text-[10px] text-[#ff6b35] hover:text-[#ff3b30] ml-2">×</button>
                </div>
                <div className="text-[9px] text-[#6b6b6b]">
                  {dot.components.length === 0
                    ? "No components"
                    : dot.components.map((c, ci) => {
                        const def = getComponentDef(c.type);
                        return `${def?.name || c.type} (${def?.category || "?"})`;
                      }).join(" | ")}
                </div>
              </button>
            ))}
          </div>
        </div>

        {selectedDot && (
          <div className="p-3 space-y-3 border-t border-[rgba(212,175,106,.2)]">
            <div className="flex justify-between items-center">
              <span className="font-bold text-[#d4af6a] text-sm">DOT #{state.selectedDot} COMPONENTS</span>
              <button onClick={() => setShowComponentPicker({ dotId: state.selectedDot!, x: 0, y: 0 })} className="px-2 py-1 text-[10px] bg-[#d4af6a] text-[#17122b] rounded hover:bg-[#f2d67c]">
                + Add Component
              </button>
            </div>
            {renderComponentList(selectedDot, state, getComponentDef, updateComponentParam, removeComponent, ELEMENTS, COMPONENT_REGISTRY)}
          </div>
        )}

        {renderComponentPickerModal(showComponentPicker, state, addComponent, setShowComponentPicker, COMPONENT_REGISTRY)}

        {/* Action buttons */}
        <div className="p-3 border-t border-[rgba(212,175,106,.2)] flex gap-2">
          <button onClick={handleSave} className="flex-1 px-3 py-2 bg-[#d4af6a] text-[#17122b] font-bold rounded hover:bg-[#f2d67c]">
            💾 Save Draft
          </button>
          <button onClick={onClose} className="flex-1 px-3 py-2 bg-[#2a2240] border border-[rgba(212,175,106,.3)] text-[#a99bc9] rounded hover:bg-[#3a3050]">
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

export default SpellDraftEditor;