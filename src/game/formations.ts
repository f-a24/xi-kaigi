// フォーメーションの定義（SPEC §3.4）
import type { Position } from "../shared/data";

export const FORMATION_IDS = ["4-4-2", "4-3-3", "4-2-3-1", "3-5-2", "3-4-3", "5-3-2"] as const;
export type FormationId = (typeof FORMATION_IDS)[number];

/** ポジションの大分類ごとの枠の数 */
export type FormationShape = Record<Position, number>;

/** 4-2-3-1 は大分類では DF4 / MF5 / FW1 として扱う */
export const FORMATIONS: Record<FormationId, FormationShape> = {
  "4-4-2": { GK: 1, DF: 4, MF: 4, FW: 2 },
  "4-3-3": { GK: 1, DF: 4, MF: 3, FW: 3 },
  "4-2-3-1": { GK: 1, DF: 4, MF: 5, FW: 1 },
  "3-5-2": { GK: 1, DF: 3, MF: 5, FW: 2 },
  "3-4-3": { GK: 1, DF: 3, MF: 4, FW: 3 },
  "5-3-2": { GK: 1, DF: 5, MF: 3, FW: 2 },
};

export function isFormationId(value: unknown): value is FormationId {
  return typeof value === "string" && (FORMATION_IDS as readonly string[]).includes(value);
}

/**
 * フォーメーションの枠を GK → DF → MF → FW の順に並べる。
 * 配列の添字が枠の番号になる（例：4-3-3 なら 0 が GK、1〜4 が DF）
 */
export function formationSlots(id: FormationId): Position[] {
  const shape = FORMATIONS[id];
  return (["GK", "DF", "MF", "FW"] as const).flatMap((pos) => Array<Position>(shape[pos]).fill(pos));
}
