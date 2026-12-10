import { useState } from "react";
import BattleGame from "./battle/BattleGame";
import ForgeApp from "./forge/ForgeApp";
import { loadForged, removeForged, upsertForged, type ForgedSpell } from "./shared/forgedSpell";

type Screen = "forge" | "battle";

function initialScreen(): Screen {
  // ?screen=forge opens the forge directly; battle stays the default.
  const fromUrl = new URLSearchParams(window.location.search).get("screen");
  return fromUrl === "forge" ? "forge" : "battle";
}

export default function App() {
  // Battle is the current main build, so it opens first.
  const [screen, setScreen] = useState<Screen>(initialScreen);
  const [forged, setForged] = useState<ForgedSpell[]>(() => loadForged());

  const saveSpell = (spell: ForgedSpell) => setForged((prev) => upsertForged(prev, spell));
  const deleteSpell = (id: string) => setForged((prev) => removeForged(prev, id));

  return (
    <div className="app-shell">
      <nav className="screen-nav" aria-label="Spellcraft screens">
        <span className="screen-nav__mark">SPELLCRAFT</span>
        <div className="screen-nav__tabs">
          <button
            type="button"
            className="screen-tab"
            aria-pressed={screen === "forge"}
            onClick={() => setScreen("forge")}
          >
            ✦ Forge
          </button>
          <button
            type="button"
            className="screen-tab"
            aria-pressed={screen === "battle"}
            onClick={() => setScreen("battle")}
          >
            ⚔ Battle
          </button>
        </div>
      </nav>

      {/*
        Both screens stay mounted. A run keeps its state while you forge, and a
        forged spell is castable the moment you save it. Only the visible screen
        runs its animation loop.
      */}
      <div hidden={screen !== "forge"}>
        <ForgeApp active={screen === "forge"} onSave={saveSpell} onDelete={deleteSpell} />
      </div>
      <div hidden={screen !== "battle"}>
        <BattleGame forged={forged} active={screen === "battle"} />
      </div>
    </div>
  );
}
