import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  COMPONENT_REGISTRY,
  type ComponentSpell,
  type ComponentType,
  type SpellNode,
  computeSpellMana,
  deleteSpell,
  generateSpellId,
  getComponentDef,
  getComponentsByCategory,
  loadSpells,
  saveSpell,
  type ElementId,
  ELEMENTS,
} from "../shared/componentSpell";

type NodePort = { nodeId: string; key: string; isInput: boolean };

const CANVAS_W = 800;
const CANVAS_H = 560;
const GRID_SIZE = 24;
const NODE_W = 220;
const NODE_HEADER_H = 30;
const PORT_R = 8;

function snap(v: number) { return Math.round(v / GRID_SIZE) * GRID_SIZE; }

function getPortPos(node: SpellNode, key: string, isInput: boolean) {
  const def = getComponentDef(node.type);
  const params = isInput ? def.inputs : def.outputs;
  const idx = params.findIndex((p) => p.key === key);
  if (idx === -1) return { x: node.position.x, y: node.position.y };
  const y = node.position.y + NODE_HEADER_H + 10 + idx * 28 + 14;
  const x = isInput ? node.position.x : node.position.x + NODE_W;
  return { x, y };
}

export default function ForgeGraphEditor({
  onSave,
  onClose,
}: { onSave: (spell: ComponentSpell) => void; onClose: () => void }) {
  const [nodes, setNodes] = useState<SpellNode[]>(() => {
    // Start with an On Cast trigger
    return [{
      id: generateSpellId(),
      type: "trigger.onCast",
      position: { x: 100, y: 100 },
      params: {},
      connections: {},
    }];
  });
  const [connections, setConnections] = useState<Record<string, { nodeId: string; inputKey: string }>>({});
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [draggingNodeId, setDraggingNodeId] = useState<string | null>(null);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const [connectingFrom, setConnectingFrom] = useState<NodePort | null>(null);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [spellName, setSpellName] = useState("New Spell");
  const [slot, setSlot] = useState(1);
  const [showPalette, setShowPalette] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const paletteRef = useRef<HTMLDivElement>(null);

  const totalMana = useMemo(() => computeSpellMana(nodes), [nodes]);

  // --- Helpers ---
  const updateNode = useCallback((id: string, patch: Partial<SpellNode>) => {
    setNodes((prev) => prev.map((n) => (n.id === id ? { ...n, ...patch } : n)));
  }, []);

  const addNode = useCallback((type: ComponentType, x: number, y: number) => {
    const id = generateSpellId();
    setNodes((prev) => [...prev, { id, type, position: { x: snap(x), y: snap(y) }, params: {}, connections: {} }]);
  }, []);

  const removeNode = useCallback((id: string) => {
    setNodes((prev) => prev.filter((n) => n.id !== id));
    setConnections((prev) => {
      const next = { ...prev };
      Object.keys(next).forEach((k) => {
        if (next[k].nodeId === id) delete next[k];
      });
      return next;
    });
    if (selectedNodeId === id) setSelectedNodeId(null);
  }, [selectedNodeId]);

  const handlePortClick = useCallback((nodeId: string, key: string, isInput: boolean) => {
    if (connectingFrom) {
      if (connectingFrom.nodeId === nodeId && connectingFrom.key === key && connectingFrom.isInput === isInput) {
        setConnectingFrom(null);
        return;
      }
      if (connectingFrom.isInput === isInput) {
        setConnectingFrom(null);
        return;
      }
      const fromNode = nodes.find((n) => n.id === connectingFrom.nodeId);
      const toNode = nodes.find((n) => n.id === nodeId);
      if (!fromNode || !toNode) { setConnectingFrom(null); return; }
      const fromDef = getComponentDef(fromNode.type);
      const toDef = getComponentDef(toNode.type);
      const fromParam = connectingFrom.isInput ? fromDef.inputs.find((p) => p.key === connectingFrom.key) : fromDef.outputs.find((p) => p.key === connectingFrom.key);
      const toParam = isInput ? toDef.inputs.find((p) => p.key === key) : toDef.outputs.find((p) => p.key === key);
      if (fromParam?.accepts && toParam?.type === "componentRef" && !fromParam.accepts.includes(toDef.type)) {
        setError("Incompatible connection");
        setTimeout(() => setError(null), 1500);
        setConnectingFrom(null);
        return;
      }
      if (isInput) {
        setConnections((prev) => ({ ...prev, [`${nodeId}:${key}`]: { nodeId: connectingFrom.nodeId, inputKey: connectingFrom.key } }));
      } else {
        setConnections((prev) => ({ ...prev, [`${connectingFrom.nodeId}:${connectingFrom.key}`]: { nodeId, inputKey: key } }));
      }
      setConnectingFrom(null);
    } else {
      setConnectingFrom({ nodeId, key, isInput });
    }
  }, [connectingFrom, nodes]);

  const handleCanvasMouseDown = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = (e.clientX - rect.left - pan.x) / zoom;
    const y = (e.clientY - rect.top - pan.y) / zoom;

    // Check if clicking a port
    for (const node of nodes) {
      const def = getComponentDef(node.type);
      [...def.inputs, ...def.outputs].forEach((p) => {
        const pos = getPortPos(node, p.key, def.inputs.some((ip) => ip.key === p.key));
        const dx = x - pos.x;
        const dy = y - pos.y;
        if (dx * dx + dy * dy < PORT_R * PORT_R * 1.5) {
          handlePortClick(node.id, p.key, def.inputs.some((ip) => ip.key === p.key));
          return;
        }
      });
    }

    // Check if clicking a node
    const clickedNode = nodes.find((n) => {
      const nodeDef = getComponentDef(n.type);
      return x >= n.position.x && x <= n.position.x + NODE_W && y >= n.position.y && y <= n.position.y + NODE_HEADER_H + 10 + Math.max(nodeDef.inputs.length, nodeDef.outputs.length) * 28;
    });
    if (clickedNode) {
      setSelectedNodeId(clickedNode.id);
      setDraggingNodeId(clickedNode.id);
      setDragOffset({ x: x - clickedNode.position.x, y: y - clickedNode.position.y });
    } else {
      setSelectedNodeId(null);
    }
  }, [nodes, pan, zoom, handlePortClick]);

  const handleCanvasMouseMove = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = (e.clientX - rect.left - pan.x) / zoom;
    const y = (e.clientY - rect.top - pan.y) / zoom;

    if (draggingNodeId) {
      updateNode(draggingNodeId, { position: { x: snap(x - dragOffset.x), y: snap(y - dragOffset.y) } });
    }
  }, [draggingNodeId, pan, zoom, updateNode]);

  const handleCanvasMouseUp = useCallback(() => {
    setDraggingNodeId(null);
  }, []);

  const handleWheel = useCallback((e: React.WheelEvent) => {
    e.preventDefault();
    if (e.ctrlKey) {
      setZoom((prev) => Math.max(0.5, Math.min(2, prev - e.deltaY * 0.001)));
    } else {
      setPan((prev) => ({ x: prev.x - e.deltaX, y: prev.y - e.deltaY }));
    }
  }, []);

  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    if (e.key === "Delete" && selectedNodeId) removeNode(selectedNodeId);
    if (e.key === "Escape") { setConnectingFrom(null); setSelectedNodeId(null); }
  }, [selectedNodeId, removeNode]);

  useEffect(() => {
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleKeyDown]);

  // --- Validation & Save ---
  const validateAndSave = useCallback(() => {
    if (!spellName.trim()) { setError("Spell needs a name"); return; }
    if (nodes.length === 0) { setError("Add at least one component"); return; }
    const hasRoot = nodes.some((n) => n.type === "trigger.onCast");
    if (!hasRoot) { setError("Spell needs an 'On Cast' trigger"); return; }
    if (totalMana > 50) { setError("Mana cost exceeds limit (50)"); return; }

    const spell: ComponentSpell = {
      id: generateSpellId(),
      name: spellName.trim(),
      slot,
      nodes: nodes.map((n) => ({ ...n, connections: {} })), // connections baked into graph topology
      createdAt: Date.now(),
      totalManaCost: totalMana,
    };
    // Bake connections into nodes for storage
    spell.nodes.forEach((n) => {
      const def = getComponentDef(n.type);
      def.outputs.forEach((out) => {
        const connKey = `${n.id}:${out.key}`;
        if (connections[connKey]) {
          n.connections[out.key] = connections[connKey];
        }
      });
    });

    onSave(spell);
    onClose();
  }, [spellName, slot, nodes, connections, totalMana, onSave, onClose]);

  // --- Render ---
  const categories = ["projectile", "aura", "trigger", "modifier"] as const;

  return (
    <div className="forge-graph" style={{ display: "flex", height: "100vh", background: "#0d0a1a", color: "#e8dcc0", fontFamily: "system-ui, sans-serif" }}>
      {/* Palette */}
      <aside className="palette" ref={paletteRef} style={{ width: 260, padding: 16, borderRight: "1px solid #2a2140", overflow: "auto", display: showPalette ? "block" : "none" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
          <h3 style={{ margin: 0, fontSize: 14, color: "#d4af37" }}>Components</h3>
          <button onClick={() => setShowPalette(false)} style={{ background: "none", border: "none", color: "#a99bc9", cursor: "pointer" }}>✕</button>
        </div>
        <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
          <input type="text" placeholder="Search..." style={{ flex: 1, padding: "6 10", background: "#161028", border: "1px solid #3a2f55", borderRadius: 6, color: "#e8dcc0", fontSize: 12 }} />
        </div>
        {categories.map((cat) => (
          <div key={cat} style={{ marginBottom: 16 }}>
            <h4 style={{ margin: "0 0 8px", fontSize: 11, textTransform: "uppercase", color: "#a99bc9", letterSpacing: "0.1em" }}>{cat}</h4>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {getComponentsByCategory(cat).map((def) => (
                <button
                  key={def.type}
                  onClick={() => {
                    const rect = canvasRef.current?.getBoundingClientRect();
                    if (rect) addNode(def.type, (rect.width / 2 - pan.x) / zoom, (rect.height / 2 - pan.y) / zoom);
                  }}
                  style={{
                    padding: "8 12",
                    background: def.color + "22",
                    border: `1px solid ${def.color}66`,
                    borderRadius: 6,
                    color: def.color,
                    fontSize: 12,
                    cursor: "pointer",
                    textAlign: "left",
                    width: "100%",
                  }}
                  title={def.description}
                >
                  <strong>{def.name}</strong>
                  <span style={{ float: "right", fontSize: 10, opacity: 0.7 }}>{def.baseManaCost} mana</span>
                </button>
              ))}
            </div>
          </div>
        ))}
      </aside>

      {/* Main Canvas Area */}
      <main style={{ flex: 1, display: "flex", flexDirection: "column", position: "relative" }}>
        {/* Toolbar */}
        <header style={{ padding: "12 16", borderBottom: "1px solid #2a2140", display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
          <button onClick={onClose} style={{ padding: "6 12", background: "#161028", border: "1px solid #3a2f55", borderRadius: 6, color: "#e8dcc0", cursor: "pointer" }}>← Back</button>
          <div style={{ flex: 1, maxWidth: 400 }}>
            <input
              type="text"
              value={spellName}
              onChange={(e) => setSpellName(e.target.value)}
              placeholder="Spell name"
              style={{ width: "100%", padding: "8 12", background: "#161028", border: "1px solid #3a2f55", borderRadius: 6, color: "#e8dcc0", fontSize: 14 }}
            />
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <label style={{ fontSize: 12, color: "#a99bc9" }}>Slot:</label>
            <select value={slot} onChange={(e) => setSlot(Number(e.target.value))} style={{ padding: "6 10", background: "#161028", border: "1px solid #3a2f55", borderRadius: 6, color: "#e8dcc0" }}>
              {[1,2,3,4,5,6,7,8,9,0].map((s) => <option key={s} value={s}>{s === 0 ? "0" : s}</option>)}
            </select>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "0 12", background: totalMana > 50 ? "#7a1f0044" : "#161028", border: `1px solid ${totalMana > 50 ? "#ff6b35" : "#3a2f55"}`, borderRadius: 6 }}>
            <span style={{ fontSize: 12, color: "#a99bc9" }}>Mana:</span>
            <strong style={{ color: totalMana > 50 ? "#ff6b35" : "#d4af37", fontSize: 18 }}>{totalMana}</strong>
            <span style={{ fontSize: 12, color: "#a99bc9" }}>/ 50</span>
          </div>
          <button onClick={validateAndSave} disabled={totalMana > 50 || !spellName.trim()} style={{ padding: "8 16", background: totalMana > 50 || !spellName.trim() ? "#3a2f55" : "#d4af37", border: "none", borderRadius: 6, color: "#0d0a1a", fontWeight: 700, cursor: totalMana > 50 || !spellName.trim() ? "not-allowed" : "pointer" }}>
            Save to Battle
          </button>
          <button onClick={() => setShowPalette(true)} style={{ padding: "8 12", background: "#161028", border: "1px solid #3a2f55", borderRadius: 6, color: "#e8dcc0", cursor: "pointer" }}>☰ Components</button>
        </header>

        {/* Canvas */}
        <div style={{ flex: 1, position: "relative", overflow: "hidden" }}>
          <canvas
            ref={canvasRef}
            width={CANVAS_W}
            height={CANVAS_H}
            style={{
              width: "100%",
              height: "100%",
              touchAction: "none",
              cursor: draggingNodeId ? "grabbing" : connectingFrom ? "crosshair" : "default",
            }}
            onMouseDown={handleCanvasMouseDown}
            onMouseMove={handleCanvasMouseMove}
            onMouseUp={handleCanvasMouseUp}
            onMouseLeave={handleCanvasMouseUp}
            onWheel={handleWheel}
          />
          {/* Connection preview line */}
          {connectingFrom && (
            <svg style={{ position: "absolute", top: 0, left: 0, width: "100%", height: "100%", pointerEvents: "none" }}>
              <defs>
                <marker id="arrow" markerWidth="10" markerHeight="10" refX="8" refY="3" orient="auto" markerUnits="strokeWidth">
                  <path d="M0,0 L0,6 L9,3 z" fill="#d4af37" />
                </marker>
              </defs>
              {(() => {
                const rect = canvasRef.current?.getBoundingClientRect();
                if (!rect) return null;
                const fromNode = nodes.find((n) => n.id === connectingFrom.nodeId);
                if (!fromNode) return null;
                const fromPos = getPortPos(fromNode, connectingFrom.key, connectingFrom.isInput);
                const mx = (rect.width / 2 - pan.x) / zoom; // approximate mouse
                const my = (rect.height / 2 - pan.y) / zoom;
                return (
                  <line
                    x1={fromPos.x * zoom + pan.x}
                    y1={fromPos.y * zoom + pan.y}
                    x2={mx}
                    y2={my}
                    stroke="#d4af37"
                    strokeWidth={2}
                    strokeDasharray="6 4"
                    markerEnd="url(#arrow)"
                  />
                );
              })()}
            </svg>
          )}
          {error && (
            <div style={{ position: "absolute", bottom: 20, left: "50%", transform: "translateX(-50%)", background: "#7a1f00", border: "1px solid #ff6b35", padding: "8 16", borderRadius: 6, fontSize: 12, color: "#ffd23d", animation: "fadeIn 0.2s" }}>
              {error}
            </div>
          )}
        </div>

        {/* Node Inspector */}
        {selectedNodeId && (
          <aside style={{ width: "100%", maxHeight: 200, borderTop: "1px solid #2a2140", background: "#161028", padding: 12, overflow: "auto" }}>
            {(() => {
              const node = nodes.find((n) => n.id === selectedNodeId);
              if (!node) return null;
              const def = getComponentDef(node.type);
              return (
                <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
                  <div style={{ minWidth: 200 }}>
                    <h4 style={{ margin: "0 0 8px", color: def.color }}>{def.name}</h4>
                    <p style={{ margin: 0, fontSize: 11, color: "#a99bc9", lineHeight: 1.4 }}>{def.description}</p>
                  </div>
                  <div style={{ flex: 1, minWidth: 200 }}>
                    {def.inputs.map((p) => (
                      <div key={p.key} style={{ marginBottom: 8 }}>
                        <label style={{ display: "block", fontSize: 11, color: "#a99bc9", marginBottom: 4 }}>{p.label}</label>
                        {p.type === "number" && (
                          <input
                            type="range"
                            min={p.min ?? 0}
                            max={p.max ?? 100}
                            step={p.step ?? 1}
                            value={node.params[p.key] as number ?? p.default}
                            onChange={(e) => updateNode(node.id, { params: { ...node.params, [p.key]: Number(e.target.value) } })}
                            style={{ width: "100%", accentColor: def.color }}
                          />
                        )}
                        {p.type === "boolean" && (
                          <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                            <input
                              type="checkbox"
                              checked={node.params[p.key] as boolean ?? p.default}
                              onChange={(e) => updateNode(node.id, { params: { ...node.params, [p.key]: e.target.checked } })}
                            />
                            <span style={{ fontSize: 12 }}>Enabled</span>
                          </label>
                        )}
                        {p.type === "element" && (
                          <select
                            value={node.params[p.key] as string ?? p.default}
                            onChange={(e) => updateNode(node.id, { params: { ...node.params, [p.key]: e.target.value } })}
                            style={{ width: "100%", padding: "6 10", background: "#0d0a1a", border: "1px solid #3a2f55", borderRadius: 4, color: "#e8dcc0", fontSize: 12 }}
                          >
                            {ELEMENTS.map((el) => <option key={el.id} value={el.id} style={{ background: "#161028" }}>{el.emoji} {el.id}</option>)}
                          </select>
                        )}
                        {p.type === "componentRef" && (
                          <div style={{ fontSize: 11, color: "#a99bc9" }}>Connected: {Object.keys(node.connections).includes(p.key) ? "Yes" : "No"}</div>
                        )}
                      </div>
                    ))}
                  </div>
                  <button onClick={() => removeNode(node.id)} style={{ alignSelf: "flex-start", padding: "6 12", background: "#7a1f00", border: "1px solid #ff6b35", borderRadius: 4, color: "#ffd23d", cursor: "pointer" }}>Delete Node</button>
                </div>
              );
            })()}
          </aside>
        )}

        {/* Mini-map / Zoom indicator */}
        <div style={{ position: "absolute", bottom: 12, right: 12, padding: "6 10", background: "#161028", border: "1px solid #3a2f55", borderRadius: 4, fontSize: 11, color: "#a99bc9" }}>
          Zoom: {Math.round(zoom * 100)}% | Nodes: {nodes.length}
        </div>
      </main>
    </div>
  );
}