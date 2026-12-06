import { describe, expect, it } from "vitest";
import {
  eligiblePlayers,
  FORMATION_IDS,
  formationSlots,
  FORMATIONS,
  openSlots,
  pickBlocker,
  type GameState,
} from "../../src/game";
import { catalogOf, makeCatalog, picking } from "./helpers";

/** 状態に獲得済みの選手を直接書き込む（判定だけを確かめるため） */
function withAcquisitions(state: GameState, list: [participantId: string, slot: number, playerId: string][]) {
  return {
    ...state,
    acquisitions: list.map(([participantId, slot, playerId]) => ({ participantId, slot, playerId, round: 1 })),
  };
}

describe("フォーメーション", () => {
  it("どのフォーメーションも GK1人の11枠で、GK → DF → MF → FW の順に並ぶ", () => {
    for (const id of FORMATION_IDS) {
      const slots = formationSlots(id);
      expect(slots).toHaveLength(11);
      expect(slots.filter((p) => p === "GK")).toHaveLength(1);
      expect(slots).toEqual([...slots].sort((a, b) => "GDMF".indexOf(a[0]!) - "GDMF".indexOf(b[0]!)));
    }
  });

  it("4-2-3-1 は大分類では DF4 / MF5 / FW1", () => {
    expect(FORMATIONS["4-2-3-1"]).toEqual({ GK: 1, DF: 4, MF: 5, FW: 1 });
  });
});

describe("openSlots", () => {
  it("埋まった枠を除いた空き枠の番号を返す", () => {
    const state = withAcquisitions(picking(["a", "b"]), [
      ["a", 0, "c1-GK-1"],
      ["a", 2, "c1-DF-1"],
    ]);
    expect(openSlots(state, "a")).toEqual({ GK: [], DF: [1, 3, 4], MF: [5, 6, 7], FW: [8, 9, 10] });
    expect(openSlots(state, "b").GK).toEqual([0]);
  });
});

describe("pickBlocker", () => {
  const catalog = makeCatalog();

  it("ほかの参加者が獲得済みの選手は指名できない", () => {
    const state = withAcquisitions(picking(["a", "b"]), [["b", 1, "c1-DF-1"]]);
    expect(pickBlocker(state, "a", "c1-DF-1", catalog)).toBe("already_taken");
  });

  it("空き枠がないポジションの選手は指名できない", () => {
    const state = withAcquisitions(picking(["a", "b"]), [["a", 0, "c1-GK-1"]]);
    expect(pickBlocker(state, "a", "c2-GK-1", catalog)).toBe("no_open_slot");
  });

  it("カタログにない選手は指名できない", () => {
    expect(pickBlocker(picking(["a", "b"]), "a", "nobody", catalog)).toBe("unknown_player");
  });

  it("チーム上限に達したクラブの選手は指名できない", () => {
    const state = withAcquisitions(picking(["a", "b"], { clubLimit: 2 }), [
      ["a", 1, "c1-DF-1"],
      ["a", 2, "c1-DF-2"],
    ]);
    expect(pickBlocker(state, "a", "c1-MF-1", catalog)).toBe("club_limit");
    expect(pickBlocker(state, "a", "c2-MF-1", catalog)).toBeNull();
    // 上限は参加者ごとに数える
    expect(pickBlocker(state, "b", "c1-MF-1", catalog)).toBeNull();
  });

  it("チーム上限なしなら同じクラブから何人でも指名できる", () => {
    const state = withAcquisitions(picking(["a", "b"], { clubLimit: null }), [
      ["a", 1, "c1-DF-1"],
      ["a", 2, "c1-DF-2"],
      ["a", 3, "c1-DF-3"],
    ]);
    expect(pickBlocker(state, "a", "c1-DF-4", catalog)).toBeNull();
  });

  it("空き枠に置ける選手が上限超えのクラブにしか残っていなければ、上限を無視して指名できる", () => {
    // GK は c1 にしかいない。a は c1 の選手をすでに1人獲得している（上限1）
    const small = catalogOf([
      { id: "gk1", clubId: "c1", positions: ["GK"] },
      { id: "gk2", clubId: "c1", positions: ["GK"] },
      { id: "df1", clubId: "c1", positions: ["DF"] },
      { id: "df2", clubId: "c2", positions: ["DF"] },
    ]);
    const base = picking(["a", "b"], { clubLimit: 1 });
    // 空き枠が GK だけになるように、a の DF・MF・FW の枠を埋めておく
    const fillers = formationSlots("4-3-3")
      .map((pos, slot) => [pos, slot] as const)
      .filter(([pos]) => pos !== "GK")
      .map(([, slot]): [string, number, string] => ["a", slot, slot === 1 ? "df1" : `x${slot}`]);
    const state = withAcquisitions(base, fillers);
    expect(pickBlocker(state, "a", "gk1", small)).toBeNull();
    expect(eligiblePlayers(state, "a", small).map((p) => p.id)).toEqual(["gk1", "gk2"]);
  });

  it("上限を満たす選手が1人でも残っていれば、上限は効いたまま", () => {
    const small = catalogOf([
      { id: "gk1", clubId: "c1", positions: ["GK"] },
      { id: "gk2", clubId: "c2", positions: ["GK"] },
      { id: "df1", clubId: "c1", positions: ["DF"] },
    ]);
    const state = withAcquisitions(picking(["a", "b"], { clubLimit: 1 }), [["a", 1, "df1"]]);
    expect(pickBlocker(state, "a", "gk1", small)).toBe("club_limit");
    expect(eligiblePlayers(state, "a", small).map((p) => p.id)).toEqual(["gk2"]);
  });
});
