// 指名できる選手の判定（SPEC §3.2）
// サーバーの検証とクライアントの絞り込み表示（F5）の両方で使う
import type { Position } from "../shared/data";
import { formationSlots, type FormationId } from "./formations";
import type { Catalog, CatalogPlayer, GameState, Participant } from "./types";

/**
 * 判定に必要な状態だけを取り出した型。
 * サーバーの GameState と、クライアントが受け取る RoomView のどちらも渡せる
 */
export type RulesState = Pick<GameState, "acquisitions" | "settings"> & {
  participants: readonly Pick<Participant, "id" | "formation">[];
};

export type PickBlocker = "unknown_player" | "already_taken" | "no_open_slot" | "club_limit";

/** 参加者の空き枠の番号（ポジションの大分類 → 空いている枠の番号の昇順） */
export function openSlots(state: RulesState, participantId: string): Record<Position, number[]> {
  const open: Record<Position, number[]> = { GK: [], DF: [], MF: [], FW: [] };
  const formation = state.participants.find((p) => p.id === participantId)?.formation;
  if (!formation) return open;
  const filled = new Set(state.acquisitions.filter((a) => a.participantId === participantId).map((a) => a.slot));
  formationSlots(formation).forEach((pos, slot) => {
    if (!filled.has(slot)) open[pos].push(slot);
  });
  return open;
}

/**
 * 選手を置く空き枠。置けるポジション（主ポジション → 経験ポジションの順）のうち、
 * 空き枠がある最初のポジションの、いちばん前の枠。置けなければ undefined
 */
export function slotFor(open: Record<Position, number[]>, player: CatalogPlayer): number | undefined {
  for (const pos of player.positions) {
    const slot = open[pos][0];
    if (slot !== undefined) return slot;
  }
  return undefined;
}

/**
 * 獲得した選手を動かせる枠（SPEC §3.2）。
 * 空き枠なら、その選手が置けるポジションの枠。埋まっている枠なら、入れ替える相手も元の枠に置けるときだけ
 */
export function movableSlots(state: RulesState, participantId: string, from: number, catalog: Catalog): number[] {
  const formation = state.participants.find((p) => p.id === participantId)?.formation;
  if (!formation) return [];
  const slots = formationSlots(formation);
  const mine = state.acquisitions.filter((a) => a.participantId === participantId);
  const moving = catalog.get(mine.find((a) => a.slot === from)?.playerId ?? "");
  if (!moving) return [];
  return slots.flatMap((pos, to) => {
    if (to === from || !moving.positions.includes(pos)) return [];
    const other = mine.find((a) => a.slot === to);
    if (!other) return [to];
    const otherPlayer = catalog.get(other.playerId);
    return otherPlayer?.positions.includes(slots[from]!) ? [to] : [];
  });
}

/** 誰かが獲得済みの選手 ID */
export function takenPlayerIds(state: Pick<GameState, "acquisitions">): Set<string> {
  return new Set(state.acquisitions.map((a) => a.playerId));
}

/** 参加者がクラブごとに獲得した人数 */
function clubCounts(state: RulesState, participantId: string, catalog: Catalog): Map<string, number> {
  const counts = new Map<string, number>();
  for (const a of state.acquisitions) {
    if (a.participantId !== participantId) continue;
    const clubId = catalog.get(a.playerId)?.clubId;
    if (clubId) counts.set(clubId, (counts.get(clubId) ?? 0) + 1);
  }
  return counts;
}

/**
 * 参加者ごとの判定の材料をまとめて計算する。
 * 選手リストを1人ずつ判定するときに、毎回数え直さないようにするため
 */
export function pickContext(state: RulesState, participantId: string, catalog: Catalog) {
  const open = openSlots(state, participantId);
  const taken = takenPlayerIds(state);
  const counts = clubCounts(state, participantId, catalog);
  const limit = state.settings.clubLimit;
  const withinLimit = (p: CatalogPlayer) => limit === null || (counts.get(p.clubId) ?? 0) < limit;
  const fitsOpenSlot = (p: CatalogPlayer) => !taken.has(p.id) && slotFor(open, p) !== undefined;

  // 例外：空き枠に置ける選手の中に、チーム上限を満たす選手が1人もいなければ上限を無視する
  let limitApplies = false;
  if (limit !== null) {
    for (const p of catalog.values()) {
      if (fitsOpenSlot(p) && withinLimit(p)) {
        limitApplies = true;
        break;
      }
    }
  }

  return {
    open,
    /** チーム上限が効いているか（false なら例外で上限を無視している） */
    limitApplies,
    blocker(player: CatalogPlayer | undefined): PickBlocker | null {
      if (!player) return "unknown_player";
      if (taken.has(player.id)) return "already_taken";
      if (slotFor(open, player) === undefined) return "no_open_slot";
      if (limitApplies && !withinLimit(player)) return "club_limit";
      return null;
    },
  };
}

/** 指名できない理由。指名できるなら null */
export function pickBlocker(
  state: RulesState,
  participantId: string,
  playerId: string,
  catalog: Catalog,
): PickBlocker | null {
  return pickContext(state, participantId, catalog).blocker(catalog.get(playerId));
}

/** 参加者がいま指名できる選手の一覧 */
export function eligiblePlayers(state: RulesState, participantId: string, catalog: Catalog): CatalogPlayer[] {
  const ctx = pickContext(state, participantId, catalog);
  return [...catalog.values()].filter((p) => ctx.blocker(p) === null);
}

/**
 * フォーメーションを変えたときの、獲得済みの選手の新しい枠（選手 ID → 枠の番号）。
 * 主ポジション → 経験ポジションの順に枠を探し、全員を置ける割り当てを二部マッチングで求める。
 * 全員は置けないなら null
 */
export function refitSlots(
  state: Pick<RulesState, "acquisitions">,
  participantId: string,
  formation: FormationId,
  catalog: Catalog,
): Map<string, number> | null {
  const slots = formationSlots(formation);
  // いまの枠の順に並べ、同じポジションの中の並びをなるべく保つ
  const mine = state.acquisitions.filter((a) => a.participantId === participantId).sort((a, b) => a.slot - b.slot);
  if (mine.length > slots.length) return null;
  const candidates = mine.map((a) => {
    const positions = catalog.get(a.playerId)?.positions ?? [];
    return positions.flatMap((pos) => slots.flatMap((p, i) => (p === pos ? [i] : [])));
  });

  const owner: (number | undefined)[] = Array(slots.length).fill(undefined);
  const assign = (i: number, seen: Set<number>): boolean => {
    // 空いている枠があればそこに置き、ほかの選手はできるだけ動かさない
    const free = candidates[i]!.find((slot) => !seen.has(slot) && owner[slot] === undefined);
    if (free !== undefined) {
      owner[free] = i;
      return true;
    }
    for (const slot of candidates[i]!) {
      if (seen.has(slot)) continue;
      seen.add(slot);
      if (owner[slot] === undefined || assign(owner[slot]!, seen)) {
        owner[slot] = i;
        return true;
      }
    }
    return false;
  };
  for (let i = 0; i < mine.length; i++) {
    if (!assign(i, new Set())) return null;
  }

  const result = new Map<string, number>();
  owner.forEach((i, slot) => {
    if (i !== undefined) result.set(mine[i]!.playerId, slot);
  });
  return result;
}
