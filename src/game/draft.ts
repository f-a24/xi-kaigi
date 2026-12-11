// ドラフトの進行（SPEC §3）
// すべて純粋関数で、受け取った状態は書き換えずに新しい状態を返す。
// 乱数（抽選・ランダム代理指名）は引数の rng から引く。
import { isFormationId } from "./formations";
import { eligiblePlayers, movableSlots, openSlots, pickBlocker, refitSlots, slotFor } from "./rules";
import type { Catalog, GameError, GameState, Lottery, Result, Reveal, RoomSettings, Rng } from "./types";

export const ROUNDS = 11;
export const MAX_PARTICIPANTS = 4;
export const MIN_PARTICIPANTS = 2;
export const NAME_MAX_LENGTH = 20;

const ok = (state: GameState): Result => ({ ok: true, state });
const fail = (error: GameError): Result => ({ ok: false, error });

/** 前後の空白を除き、連続する空白を1つにまとめる。使えない名前なら null */
export function normalizeName(name: unknown): string | null {
  if (typeof name !== "string") return null;
  const normalized = name.normalize("NFC").replace(/\s+/g, " ").trim();
  const length = [...normalized].length;
  return length >= 1 && length <= NAME_MAX_LENGTH ? normalized : null;
}

/** 0 以上 n 未満の整数を引く */
function pickIndex(rng: Rng, n: number): number {
  return Math.min(Math.floor(rng() * n), n - 1);
}

// ---------------------------------------------------------------------------
// ロビー

export function createRoom(input: {
  hostId: string;
  hostName: string;
  settings: RoomSettings;
  now: Date;
}): Result {
  const name = normalizeName(input.hostName);
  if (!name) return fail("invalid_name");
  return ok({
    phase: "lobby",
    settings: input.settings,
    hostId: input.hostId,
    participants: [{ id: input.hostId, name, formation: null }],
    round: 0,
    pickerIds: [],
    pendingPicks: {},
    acquisitions: [],
    reveal: null,
    createdAt: input.now.toISOString(),
  });
}

/** ルームに参加する（ロビーにいる間だけ） */
export function join(state: GameState, input: { id: string; name: string }): Result {
  if (state.phase !== "lobby") return fail("not_in_lobby");
  if (state.participants.some((p) => p.id === input.id)) return fail("already_joined");
  if (state.participants.length >= MAX_PARTICIPANTS) return fail("room_full");
  const name = normalizeName(input.name);
  if (!name) return fail("invalid_name");
  if (state.participants.some((p) => p.name === name)) return fail("name_taken");
  const next = structuredClone(state);
  next.participants.push({ id: input.id, name, formation: null });
  return ok(next);
}

/** ホストがドラフトを開始し、フォーメーション選択に進む */
export function start(state: GameState, actorId: string): Result {
  if (actorId !== state.hostId) return fail("not_host");
  if (state.phase !== "lobby") return fail("not_in_lobby");
  if (state.participants.length < MIN_PARTICIPANTS) return fail("not_enough_participants");
  return ok({ ...structuredClone(state), phase: "formation" });
}

// ---------------------------------------------------------------------------
// フォーメーション選択

/** フォーメーションを選ぶ。全員が選び終えたらラウンド1へ進む */
export function chooseFormation(state: GameState, participantId: string, formation: unknown): Result {
  if (state.phase !== "formation") return fail("not_in_formation");
  if (!isFormationId(formation)) return fail("invalid_formation");
  const next = structuredClone(state);
  const me = next.participants.find((p) => p.id === participantId);
  if (!me) return fail("not_participant");
  me.formation = formation;
  return ok(startDraftIfReady(next));
}

/**
 * 指名中にフォーメーションを変える。獲得済みの選手は新しいフォーメーションの枠に置き直す。
 * 伏せ指名を確定したあとは、公開まで変えられない（確定した選手の枠がなくなるのを防ぐ）
 */
export function changeFormation(state: GameState, participantId: string, formation: unknown, catalog: Catalog): Result {
  if (state.phase !== "picking") return fail("not_in_formation");
  if (!isFormationId(formation)) return fail("invalid_formation");
  const me = state.participants.find((p) => p.id === participantId);
  if (!me) return fail("not_participant");
  if (state.pendingPicks[participantId] !== undefined) return fail("already_confirmed");
  if (me.formation === formation) return ok(state);
  const slots = refitSlots(state, participantId, formation, catalog);
  if (!slots) return fail("formation_unfit");
  const next = structuredClone(state);
  next.participants.find((p) => p.id === participantId)!.formation = formation;
  for (const a of next.acquisitions) {
    if (a.participantId === participantId) a.slot = slots.get(a.playerId)!;
  }
  return ok(next);
}

function startDraftIfReady(state: GameState): GameState {
  return state.participants.every((p) => p.formation !== null) ? beginRound(state, 1) : state;
}

// ---------------------------------------------------------------------------
// 指名・公開・抽選

/** ラウンドを始める（全員が指名する） */
function beginRound(state: GameState, round: number): GameState {
  return {
    ...state,
    phase: "picking",
    round,
    pickerIds: state.participants.map((p) => p.id),
    pendingPicks: {},
    reveal: null,
  };
}

/** 伏せて指名を確定する。確定後は変更できない */
export function confirmPick(state: GameState, participantId: string, playerId: string, catalog: Catalog): Result {
  if (state.phase !== "picking") return fail("not_picking");
  if (!state.participants.some((p) => p.id === participantId)) return fail("not_participant");
  if (!state.pickerIds.includes(participantId)) return fail("not_your_turn");
  if (state.pendingPicks[participantId] !== undefined) return fail("already_confirmed");
  const blocker = pickBlocker(state, participantId, playerId, catalog);
  if (blocker) return fail(blocker);
  const next = structuredClone(state);
  next.pendingPicks[participantId] = playerId;
  return ok(next);
}

/** 指名するべき全員が確定したか（Durable Object はこれが true になったら reveal を呼ぶ） */
export function isReadyToReveal(state: GameState): boolean {
  return (
    state.phase === "picking" &&
    state.pickerIds.length > 0 &&
    state.pickerIds.every((id) => state.pendingPicks[id] !== undefined)
  );
}

/**
 * 指名を一斉公開し、競合は抽選で決める。
 * 競合しなかった指名と抽選の当選者は、この時点で獲得が確定する
 */
export function reveal(state: GameState, catalog: Catalog, rng: Rng): Result {
  if (!isReadyToReveal(state)) return fail("not_ready");
  const next = structuredClone(state);

  // 指名を参加順に並べ、選手ごとにまとめる
  const picks = next.participants
    .filter((p) => next.pickerIds.includes(p.id))
    .map((p) => ({ participantId: p.id, playerId: next.pendingPicks[p.id]! }));
  const byPlayer = new Map<string, string[]>();
  for (const { participantId, playerId } of picks) {
    byPlayer.set(playerId, [...(byPlayer.get(playerId) ?? []), participantId]);
  }

  const lotteries: Lottery[] = [];
  for (const [playerId, candidateIds] of byPlayer) {
    let winnerId = candidateIds[0]!;
    if (candidateIds.length > 1) {
      winnerId = candidateIds[pickIndex(rng, candidateIds.length)]!;
      lotteries.push({ playerId, candidateIds, winnerId });
    }
    const player = catalog.get(playerId);
    const slot = player ? slotFor(openSlots(next, winnerId), player) : undefined;
    // 確定時に検証済みなので通常は起きない
    if (slot === undefined) throw new Error(`空き枠がありません：${winnerId} / ${playerId}`);
    next.acquisitions.push({ participantId: winnerId, slot, playerId, round: next.round });
  }

  const revealed: Reveal = { round: next.round, picks, lotteries };
  return ok({ ...next, phase: "revealing", pendingPicks: {}, reveal: revealed });
}

/**
 * 公開・抽選の演出が終わったら次へ進める。
 * revealing → lottery（競合があるとき）→ 再指名（負けた人だけ）または次のラウンド、最後は finished
 */
export function proceed(state: GameState): Result {
  if (state.phase === "revealing" && state.reveal && state.reveal.lotteries.length > 0) {
    return ok({ ...structuredClone(state), phase: "lottery" });
  }
  if (state.phase === "revealing" || state.phase === "lottery") {
    const losers = new Set(
      (state.reveal?.lotteries ?? []).flatMap((l) => l.candidateIds.filter((id) => id !== l.winnerId)),
    );
    const pickerIds = state.participants.map((p) => p.id).filter((id) => losers.has(id));
    return ok(finishSubRound(structuredClone(state), pickerIds));
  }
  return fail("not_ready");
}

/** 抽選に負けた人がいれば再指名へ、いなければ次のラウンド（最後のラウンドなら結果）へ */
function finishSubRound(state: GameState, loserIds: string[]): GameState {
  if (loserIds.length > 0) {
    return { ...state, phase: "picking", pickerIds: loserIds, pendingPicks: {}, reveal: null };
  }
  if (state.round >= ROUNDS) {
    return { ...state, phase: "finished", pickerIds: [], pendingPicks: {}, reveal: null };
  }
  return beginRound(state, state.round + 1);
}

// ---------------------------------------------------------------------------
// 枠の移動

/**
 * 獲得した選手を別の枠に動かす（空き枠へ移す、または埋まっている枠の選手と入れ替える）。
 * 同じポジションの中での並べ替えのほか、経験ポジションの枠へも動かせる。ドラフト中と結果表示のあとにできる
 */
export function moveSlot(state: GameState, participantId: string, from: unknown, to: unknown, catalog: Catalog): Result {
  if (state.phase === "lobby" || state.phase === "formation") return fail("not_picking");
  if (!state.participants.some((p) => p.id === participantId)) return fail("not_participant");
  if (typeof from !== "number" || typeof to !== "number") return fail("invalid_move");
  if (!movableSlots(state, participantId, from, catalog).includes(to)) return fail("invalid_move");
  const next = structuredClone(state);
  for (const a of next.acquisitions) {
    if (a.participantId !== participantId) continue;
    if (a.slot === from) a.slot = to;
    else if (a.slot === to) a.slot = from;
  }
  return ok(next);
}

// ---------------------------------------------------------------------------
// ホストの操作（F15）

/**
 * ホストが代わりに指名を確定する。
 * playerId が null なら、指名できる選手からランダムに選ぶ
 */
export function proxyPick(
  state: GameState,
  actorId: string,
  targetId: string,
  playerId: string | null,
  catalog: Catalog,
  rng: Rng,
): Result {
  if (actorId !== state.hostId) return fail("not_host");
  if (!state.participants.some((p) => p.id === targetId)) return fail("not_participant");
  let chosen = playerId;
  if (chosen === null) {
    if (state.phase !== "picking") return fail("not_picking");
    const candidates = eligiblePlayers(state, targetId, catalog);
    if (candidates.length === 0) return fail("no_candidates");
    chosen = candidates[pickIndex(rng, candidates.length)]!.id;
  }
  return confirmPick(state, targetId, chosen, catalog);
}

/**
 * 参加者をルームから外す。獲得していた選手は解放され、再び指名できるようになる。
 * 公開・抽選の演出中と結果表示のあとは外せない
 */
export function kick(state: GameState, actorId: string, targetId: string): Result {
  if (actorId !== state.hostId) return fail("not_host");
  if (targetId === state.hostId) return fail("cannot_kick_host");
  if (!state.participants.some((p) => p.id === targetId)) return fail("not_participant");
  if (state.phase === "revealing" || state.phase === "lottery" || state.phase === "finished") return fail("busy");

  const next = structuredClone(state);
  next.participants = next.participants.filter((p) => p.id !== targetId);
  next.acquisitions = next.acquisitions.filter((a) => a.participantId !== targetId);
  next.pickerIds = next.pickerIds.filter((id) => id !== targetId);
  delete next.pendingPicks[targetId];

  if (next.phase === "formation") return ok(startDraftIfReady(next));
  // 再指名を待っていたのが外された人だけなら、ラウンドを終える
  if (next.phase === "picking" && next.pickerIds.length === 0) return ok(finishSubRound(next, []));
  return ok(next);
}
