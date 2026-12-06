// 経験ポジション（複数のポジションに置ける選手）と、枠の移動（SPEC §3.2）
import { describe, expect, it } from "vitest";
import {
  confirmPick,
  eligiblePlayers,
  moveSlot,
  movableSlots,
  pickBlocker,
  reveal,
  type GameState,
} from "../../src/game";
import { catalogOf, errorOf, fixedRng, lobby, picking, unwrap } from "./helpers";

// 4-4-2 の枠：0 が GK、1〜4 が DF、5〜8 が MF、9・10 が FW
const catalog = catalogOf([
  { id: "fw1", clubId: "c1", positions: ["FW"] },
  { id: "fw2", clubId: "c2", positions: ["FW"] },
  { id: "fw3", clubId: "c3", positions: ["FW"] },
  // ウインガー：主ポジションは FW、MF にも置ける
  { id: "wing", clubId: "c4", positions: ["FW", "MF"] },
  { id: "mf1", clubId: "c5", positions: ["MF"] },
  { id: "df1", clubId: "c6", positions: ["DF"] },
  { id: "df2", clubId: "c7", positions: ["DF"] },
  // 守備的 MF：主ポジションは MF、DF にも置ける
  { id: "dm", clubId: "c8", positions: ["MF", "DF"] },
]);

/** a が指定の枠に選手を獲得済みの状態（b は何も持っていない） */
function withAcquisitions(slots: Record<number, string>): GameState {
  const state = picking(["a", "b"], { formation: "4-4-2", clubLimit: null });
  for (const [slot, playerId] of Object.entries(slots)) {
    state.acquisitions.push({ participantId: "a", slot: Number(slot), playerId, round: 1 });
  }
  return state;
}

describe("経験ポジションでの指名", () => {
  it("主ポジションの枠が埋まっていても、経験ポジションの枠が空いていれば指名できる", () => {
    const state = withAcquisitions({ 9: "fw1", 10: "fw2" });
    expect(pickBlocker(state, "a", "fw3", catalog)).toBe("no_open_slot");
    expect(pickBlocker(state, "a", "wing", catalog)).toBeNull();
    expect(eligiblePlayers(state, "a", catalog).map((p) => p.id)).toContain("wing");
  });

  it("公開すると主ポジションの空き枠に入り、なければ経験ポジションの空き枠に入る", () => {
    // a は FW が埋まっているので MF の最初の枠（5）へ、b は FW の最初の枠（9）へ
    let state = withAcquisitions({ 9: "fw1", 10: "fw2" });
    state = unwrap(confirmPick(state, "a", "wing", catalog));
    state = unwrap(confirmPick(state, "b", "dm", catalog));
    state = unwrap(reveal(state, catalog, fixedRng(0)));
    expect(state.acquisitions.slice(2)).toEqual([
      { participantId: "a", slot: 5, playerId: "wing", round: 1 },
      { participantId: "b", slot: 5, playerId: "dm", round: 1 },
    ]);
  });
});

describe("枠の移動", () => {
  it("同じポジションの中で並べ替えられる（空き枠へ移す・入れ替える）", () => {
    let state = withAcquisitions({ 1: "df1", 2: "df2" });
    state = unwrap(moveSlot(state, "a", 1, 2, catalog));
    expect(state.acquisitions.map((a) => [a.slot, a.playerId])).toEqual([
      [2, "df1"],
      [1, "df2"],
    ]);
    state = unwrap(moveSlot(state, "a", 2, 4, catalog));
    expect(state.acquisitions.find((a) => a.playerId === "df1")!.slot).toBe(4);
  });

  it("経験ポジションの枠へも動かせる。入れ替えは、相手も元の枠に置けるときだけ", () => {
    const state = withAcquisitions({ 9: "wing", 5: "mf1", 6: "dm" });
    // wing（FW/MF）は MF の空き枠へ動かせるが、FW に置けない mf1・dm とは入れ替えられない
    expect(movableSlots(state, "a", 9, catalog)).toEqual([7, 8, 10]);
    expect(errorOf(moveSlot(state, "a", 9, 5, catalog))).toBe("invalid_move");
    // dm（MF/DF）は DF の枠と、MF の枠（mf1 との入れ替えを含む）へ動かせる
    expect(movableSlots(state, "a", 6, catalog)).toEqual([1, 2, 3, 4, 5, 7, 8]);
    const moved = unwrap(moveSlot(state, "a", 6, 1, catalog));
    expect(moved.acquisitions.find((a) => a.playerId === "dm")!.slot).toBe(1);
  });

  it("GK の枠や、選手のいない枠からは動かせない。ほかの人の枠も動かせない", () => {
    const state = withAcquisitions({ 9: "fw1" });
    expect(errorOf(moveSlot(state, "a", 9, 0, catalog))).toBe("invalid_move");
    expect(errorOf(moveSlot(state, "a", 3, 4, catalog))).toBe("invalid_move");
    expect(errorOf(moveSlot(state, "b", 9, 10, catalog))).toBe("invalid_move");
    expect(errorOf(moveSlot(state, "a", "9", 10, catalog))).toBe("invalid_move");
  });

  it("ドラフトが始まる前は動かせない", () => {
    expect(errorOf(moveSlot(lobby(["a", "b"]), "a", 1, 2, catalog))).toBe("not_picking");
  });
});
