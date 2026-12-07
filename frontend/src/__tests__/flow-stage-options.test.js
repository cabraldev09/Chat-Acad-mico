import { describe, expect, it } from "vitest";
import fs from "fs";

import { stageOptions } from "../pages/Chatbot/stageOptions";

// X-1: o editor de fluxo não oferece a coluna de ganho ("Matriculado" só pela matrícula na tela)
const stages = [{ id: 1, name: "Novo lead", type: "open" }, { id: 8, name: "Matriculado", type: "won" }, { id: 9, name: "Perdido", type: "lost" }];

describe("etapas que o bloco do fluxo oferece", () => {
  it("sem a coluna de ganho", () => {
    expect(stageOptions(stages, null).map((s) => s.id)).toEqual([1, 9]);
  });

  it("um fluxo antigo que já apontava para o ganho mostra a coluna, desligada e explicada", () => {
    const kept = stageOptions(stages, 8).find((s) => s.id === 8);
    expect(kept).toMatchObject({ disabled: true });
    expect(kept.label).toMatch(/só pela matrícula/);
  });

  it("os dois seletores de etapa do editor usam a mesma lista", () => {
    const src = fs.readFileSync("src/pages/Chatbot/Inspector.js", "utf8");
    expect(src.match(/stageOptions\(lists\.stages, d\.stageId\)/g)).toHaveLength(2);
    expect(src).not.toMatch(/lists\.stages\.map/);
  });
});
