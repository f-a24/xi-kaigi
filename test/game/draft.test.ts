import { describe, expect, it } from "vitest";
import {
  changeFormation,
  chooseFormation,
  confirmPick,
  createRoom,
  isReadyToReveal,
  join,
  kick,
  MAX_PARTICIPANTS,
  normalizeName,
  pickBlocker,
  proceed,
  proxyPick,
  reveal,
  ROUNDS,
  start,
  type GameState,
} from "../../src/game";
import { catalogOf, errorOf, fixedRng, lobby, makeCatalog, picking, unwrap } from "./helpers";

const catalog = makeCatalog();

/** 全員の指名を確定して公開する */
function pickAll(state: GameState, picks: Record<string, string>, rng = fixedRng(0)): GameState {
  for (const [id, playerId] of Object.entries(picks)) state = unwrap(confirmPick(state, id, playerId, catalog));
  return unwrap(reveal(state, catalog, rng));
}

/** 演出が終わったとして、指名フェーズ（または結果）まで進める */
function proceedToPicking(state: GameState): GameState {
  while (state.phase === "revealing" || state.phase === "lottery") state = unwrap(proceed(state));
  return state;
}

describe("名前", () => {
  it("前後の空白を除き、1〜20文字だけを受け付ける", () => {
    expect(normalizeName("  たろう  ")).toBe("たろう");
    expect(normalizeName("a   b")).toBe("a b");
    expect(normalizeName("   ")).toBeNull();
    expect(normalizeName("あ".repeat(20))).toBe("あ".repeat(20));
    expect(normalizeName("あ".repeat(21))).toBeNull();
    expect(normalizeName(42)).toBeNull();
  });
});

describe("ロビー", () => {
  it("ホストだけがいるロビーを作る", () => {
    const state = unwrap(
      createRoom({ hostId: "h", hostName: "ホスト", settings: { clubLimit: 2 }, now: new Date("2026-12-06T00:00:00Z") }),
    );
    expect(state).toMatchObject({
      phase: "lobby",
      hostId: "h",
      participants: [{ id: "h", name: "ホスト", formation: null }],
      createdAt: "2026-12-06T00:00:00.000Z",
    });
  });

  it(`参加は ${MAX_PARTICIPANTS} 人まで`, () => {
    const full = lobby(["a", "b", "c", "d"]);
    expect(errorOf(join(full, { id: "e", name: "e" }))).toBe("room_full");
  });

  it("同じ名前・同じ ID では参加できない", () => {
    const state = lobby(["a", "b"]);
    expect(errorOf(join(state, { id: "c", name: " b " }))).toBe("name_taken");
    expect(errorOf(join(state, { id: "b", name: "別名" }))).toBe("already_joined");
    expect(errorOf(join(state, { id: "c", name: "" }))).toBe("invalid_name");
  });

  it("ドラフト開始後は参加できない", () => {
    const started = unwrap(start(lobby(["a", "b"]), "a"));
    expect(errorOf(join(started, { id: "c", name: "c" }))).toBe("not_in_lobby");
  });

  it("開始できるのはホストだけで、2人以上必要", () => {
    expect(errorOf(start(lobby(["a", "b"]), "b"))).toBe("not_host");
    expect(errorOf(start(lobby(["a"]), "a"))).toBe("not_enough_participants");
    expect(unwrap(start(lobby(["a", "b"]), "a")).phase).toBe("formation");
  });

  it("元の状態は書き換えない", () => {
    const state = lobby(["a"]);
    const snapshot = structuredClone(state);
    join(state, { id: "b", name: "b" });
    expect(state).toEqual(snapshot);
  });
});

describe("フォーメーション選択", () => {
  it("全員が選び終えたらラウンド1の指名に進む", () => {
    let state = unwrap(start(lobby(["a", "b"]), "a"));
    state = unwrap(chooseFormation(state, "a", "4-4-2"));
    expect(state.phase).toBe("formation");
    // 全員が選ぶまでは選び直せる
    state = unwrap(chooseFormation(state, "a", "3-5-2"));
    state = unwrap(chooseFormation(state, "b", "4-3-3"));
    expect(state).toMatchObject({ phase: "picking", round: 1, pickerIds: ["a", "b"] });
    expect(state.participants.map((p) => p.formation)).toEqual(["3-5-2", "4-3-3"]);
  });

  it("用意していないフォーメーションは選べない", () => {
    const state = unwrap(start(lobby(["a", "b"]), "a"));
    expect(errorOf(chooseFormation(state, "a", "2-3-5"))).toBe("invalid_formation");
    expect(errorOf(chooseFormation(state, "z", "4-4-2"))).toBe("not_participant");
  });
});


describe("指名中のフォーメーション変更", () => {
  /** a が 4-3-3 で FW を3人そろえた状態（ラウンド4の指名待ち） */
  function threeForwards(): GameState {
    let state = picking(["a", "b"]);
    for (const [n, b] of [[1, "c2-GK-1"], [3, "c4-DF-1"], [5, "c6-DF-1"]] as const) {
      state = proceedToPicking(pickAll(state, { a: `c${n}-FW-1`, b }));
    }
    return state;
  }

  it("獲得済みの選手を新しい枠に置き直す", () => {
    const state = unwrap(changeFormation(threeForwards(), "a", "3-4-3", catalog));
    expect(state.participants[0]!.formation).toBe("3-4-3");
    // 3-4-3 の FW は枠 8〜10
    const slots = state.acquisitions.filter((a) => a.participantId === "a").map((a) => a.slot);
    expect(slots).toEqual([8, 9, 10]);
    // 相手の枠はそのまま
    expect(state.acquisitions.filter((a) => a.participantId === "b").map((a) => a.slot)).toEqual([0, 1, 2]);
  });

  it("獲得済みの選手が収まらないフォーメーションには変えられない", () => {
    expect(errorOf(changeFormation(threeForwards(), "a", "4-4-2", catalog))).toBe("formation_unfit");
  });

  it("経験ポジションの枠も使って収める", () => {
    const flexible = catalogOf([
      ...catalog.values(),
      { id: "x-FWMF", clubId: "x", positions: ["FW", "MF"] },
    ]);
    let state = picking(["a", "b"]);
    for (const [a, b] of [["c1-FW-1", "c2-GK-1"], ["c3-FW-1", "c4-DF-1"], ["x-FWMF", "c6-DF-1"]] as const) {
      for (const [id, p] of Object.entries({ a, b })) state = unwrap(confirmPick(state, id, p, flexible));
      state = proceedToPicking(unwrap(reveal(state, flexible, fixedRng(0))));
    }
    state = unwrap(changeFormation(state, "a", "4-4-2", flexible));
    const slotOf = (id: string) => state.acquisitions.find((a) => a.playerId === id)!.slot;
    // 4-4-2：MF は枠 5〜8、FW は枠 9〜10
    expect([slotOf("c1-FW-1"), slotOf("c3-FW-1")]).toEqual([9, 10]);
    expect(slotOf("x-FWMF")).toBe(5);
  });

  it("指名を確定したあとと、ドラフトの前後には変えられない", () => {
    const confirmed = unwrap(confirmPick(picking(["a", "b"]), "a", "c1-FW-1", catalog));
    expect(errorOf(changeFormation(confirmed, "a", "4-4-2", catalog))).toBe("already_confirmed");
    // 確定していない人は変えられる
    expect(errorOf(changeFormation(confirmed, "b", "4-4-2", catalog))).toBeNull();
    expect(errorOf(changeFormation(lobby(["a", "b"]), "a", "4-4-2", catalog))).toBe("not_in_formation");
    expect(errorOf(changeFormation(picking(["a", "b"]), "a", "2-3-5", catalog))).toBe("invalid_formation");
  });
});

describe("指名と公開", () => {
  it("指名は確定後に変更できず、全員が確定するまで公開できない", () => {
    let state = picking(["a", "b"]);
    state = unwrap(confirmPick(state, "a", "c1-FW-1", catalog));
    expect(errorOf(confirmPick(state, "a", "c1-FW-2", catalog))).toBe("already_confirmed");
    expect(isReadyToReveal(state)).toBe(false);
    expect(errorOf(reveal(state, catalog, fixedRng(0)))).toBe("not_ready");
    state = unwrap(confirmPick(state, "b", "c2-GK-1", catalog));
    expect(isReadyToReveal(state)).toBe(true);
  });

  it("競合がなければ全員が獲得し、次のラウンドに進む", () => {
    let state = pickAll(picking(["a", "b"]), { a: "c1-FW-1", b: "c2-GK-1" });
    expect(state.phase).toBe("revealing");
    expect(state.pendingPicks).toEqual({});
    expect(state.reveal).toEqual({
      round: 1,
      picks: [
        { participantId: "a", playerId: "c1-FW-1" },
        { participantId: "b", playerId: "c2-GK-1" },
      ],
      lotteries: [],
    });
    // 4-3-3 の FW の最初の枠は 8、GK は 0
    expect(state.acquisitions).toEqual([
      { participantId: "a", slot: 8, playerId: "c1-FW-1", round: 1 },
      { participantId: "b", slot: 0, playerId: "c2-GK-1", round: 1 },
    ]);
    state = unwrap(proceed(state));
    expect(state).toMatchObject({ phase: "picking", round: 2, pickerIds: ["a", "b"], reveal: null });
  });

  it("競合したら抽選し、負けた人だけが同じラウンドで指名し直す", () => {
    // 乱数 0.99 → 候補 [a, b, c] の最後の c が当選
    let state = pickAll(picking(["a", "b", "c"]), { a: "c1-FW-1", b: "c1-FW-1", c: "c1-FW-1" }, fixedRng(0.99));
    expect(state.reveal?.lotteries).toEqual([{ playerId: "c1-FW-1", candidateIds: ["a", "b", "c"], winnerId: "c" }]);
    expect(state.acquisitions.map((a) => [a.participantId, a.playerId])).toEqual([["c", "c1-FW-1"]]);

    state = unwrap(proceed(state));
    expect(state.phase).toBe("lottery");
    state = unwrap(proceed(state));
    expect(state).toMatchObject({ phase: "picking", round: 1, pickerIds: ["a", "b"], reveal: null });

    // 当選した c は指名しない。獲得済みの選手はもう選べない
    expect(errorOf(confirmPick(state, "c", "c2-FW-1", catalog))).toBe("not_your_turn");
    expect(errorOf(confirmPick(state, "a", "c1-FW-1", catalog))).toBe("already_taken");

    // 再指名でも競合 → 乱数 0 で a が当選 → b がもう一度
    state = proceedToPicking(pickAll(state, { a: "c2-FW-1", b: "c2-FW-1" }, fixedRng(0)));
    expect(state).toMatchObject({ phase: "picking", round: 1, pickerIds: ["b"] });
    state = proceedToPicking(pickAll(state, { b: "c3-FW-1" }));
    expect(state).toMatchObject({ phase: "picking", round: 2, pickerIds: ["a", "b", "c"] });
  });

  it("競合が2件あっても、それぞれ抽選する", () => {
    const state = pickAll(
      picking(["a", "b", "c", "d"]),
      { a: "c1-FW-1", b: "c1-FW-1", c: "c2-GK-1", d: "c2-GK-1" },
      fixedRng(0, 0.6),
    );
    expect(state.reveal?.lotteries.map((l) => l.winnerId)).toEqual(["a", "d"]);
    expect(unwrap(proceed(unwrap(proceed(state)))).pickerIds).toEqual(["b", "c"]);
  });

  it(`${ROUNDS} ラウンドで全員の枠が埋まり、結果に進む`, () => {
    let state = picking(["a", "b"], { formation: "4-4-2" });
    // チーム上限2を守り、2人の指名が重ならない組み合わせ（GK・DF・MF・FW の順に埋める）
    const planA = ["c1-GK-1", "c1-DF-1", "c2-DF-1", "c2-DF-2", "c3-DF-1", "c3-MF-1", "c4-MF-1", "c4-MF-2", "c5-MF-1", "c5-FW-1", "c6-FW-1"];
    const planB = ["c6-GK-1", "c6-DF-1", "c7-DF-1", "c7-DF-2", "c8-DF-1", "c8-MF-1", "c9-MF-1", "c9-MF-2", "c10-MF-1", "c10-FW-1", "c1-FW-1"];
    for (let r = 0; r < ROUNDS; r++) {
      expect(state.round).toBe(r + 1);
      state = proceedToPicking(pickAll(state, { a: planA[r]!, b: planB[r]! }));
    }
    expect(state.phase).toBe("finished");
    expect(state.acquisitions).toHaveLength(22);
    for (const id of ["a", "b"]) {
      const slots = state.acquisitions.filter((a) => a.participantId === id).map((a) => a.slot);
      expect(slots.sort((x, y) => x - y)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    }
  });

  it("指名フェーズ以外では指名できない", () => {
    const state = pickAll(picking(["a", "b"]), { a: "c1-FW-1", b: "c2-GK-1" });
    expect(errorOf(confirmPick(state, "a", "c3-FW-1", catalog))).toBe("not_picking");
    expect(errorOf(proceed(picking(["a", "b"])))).toBe("not_ready");
  });
});

describe("代理指名", () => {
  it("ホストが選んだ選手で、代わりに確定する", () => {
    const state = unwrap(proxyPick(picking(["a", "b"]), "a", "b", "c1-FW-1", catalog, fixedRng(0)));
    expect(state.pendingPicks).toEqual({ b: "c1-FW-1" });
  });

  it("選手を選ばなければ、指名できる選手からランダムに選ぶ", () => {
    let state = picking(["a", "b"], { clubLimit: 1 });
    state = proceedToPicking(pickAll(state, { a: "c1-FW-1", b: "c1-DF-1" }));
    state = unwrap(proxyPick(state, "a", "b", null, catalog, fixedRng(0.5)));
    const chosen = state.pendingPicks.b!;
    expect(chosen).toBeDefined();
    // 指名できる選手を選んでいる（c1 は上限1に達しているので選ばれない）
    const before = { ...state, pendingPicks: {} };
    expect(pickBlocker(before, "b", chosen, catalog)).toBeNull();
    expect(chosen.startsWith("c1-")).toBe(false);
  });

  it("ホスト以外は代理指名できない", () => {
    expect(errorOf(proxyPick(picking(["a", "b"]), "b", "a", null, catalog, fixedRng(0)))).toBe("not_host");
  });
});

describe("キック", () => {
  it("外された人が獲得していた選手は解放され、再び指名できる", () => {
    let state = proceedToPicking(pickAll(picking(["a", "b", "c"]), { a: "c1-FW-1", b: "c2-FW-1", c: "c3-FW-1" }));
    state = unwrap(kick(state, "a", "b"));
    expect(state.participants.map((p) => p.id)).toEqual(["a", "c"]);
    expect(state.pickerIds).toEqual(["a", "c"]);
    expect(state.acquisitions.map((a) => a.playerId)).toEqual(["c1-FW-1", "c3-FW-1"]);
    expect(pickBlocker(state, "c", "c2-FW-1", catalog)).toBeNull();
  });

  it("確定済みの指名を待っている人を外すと、そのまま公開できる", () => {
    let state = unwrap(confirmPick(picking(["a", "b", "c"]), "a", "c1-FW-1", catalog));
    state = unwrap(confirmPick(state, "b", "c2-FW-1", catalog));
    state = unwrap(kick(state, "a", "c"));
    expect(isReadyToReveal(state)).toBe(true);
  });

  it("再指名を待っていたのが外された人だけなら、次のラウンドに進む", () => {
    let state = proceedToPicking(pickAll(picking(["a", "b"]), { a: "c1-FW-1", b: "c1-FW-1" }, fixedRng(0)));
    expect(state.pickerIds).toEqual(["b"]);
    state = unwrap(kick(state, "a", "b"));
    expect(state).toMatchObject({ phase: "picking", round: 2, pickerIds: ["a"] });
  });

  it("フォーメーション未選択の人を外すと、ラウンド1に進む", () => {
    let state = unwrap(start(lobby(["a", "b", "c"]), "a"));
    state = unwrap(chooseFormation(state, "a", "4-4-2"));
    state = unwrap(chooseFormation(state, "b", "4-4-2"));
    state = unwrap(kick(state, "a", "c"));
    expect(state).toMatchObject({ phase: "picking", round: 1, pickerIds: ["a", "b"] });
  });

  it("ホストは外せず、ホスト以外は外せず、公開・抽選の演出中は外せない", () => {
    const state = picking(["a", "b", "c"]);
    expect(errorOf(kick(state, "a", "a"))).toBe("cannot_kick_host");
    expect(errorOf(kick(state, "b", "c"))).toBe("not_host");
    expect(errorOf(kick(state, "a", "z"))).toBe("not_participant");
    const revealing = pickAll(state, { a: "c1-FW-1", b: "c2-FW-1", c: "c3-FW-1" });
    expect(errorOf(kick(revealing, "a", "b"))).toBe("busy");
  });
});
