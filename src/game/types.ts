// ドラフトの状態の型（SPEC §3・§6.4）
// Durable Object がこの状態を保存し、src/game の純粋関数で更新する
import type { Position } from "../shared/data";
import type { FormationId } from "./formations";

export const PHASES = ["lobby", "formation", "picking", "revealing", "lottery", "finished"] as const;
export type Phase = (typeof PHASES)[number];

/** チーム上限（null は上限なし） */
export const CLUB_LIMITS = [null, 1, 2, 3] as const;
export type ClubLimit = (typeof CLUB_LIMITS)[number];

export type RoomSettings = {
  clubLimit: ClubLimit;
};

export const DEFAULT_SETTINGS: RoomSettings = { clubLimit: 2 };

export type Participant = {
  id: string;
  name: string;
  /** フォーメーション選択が済むまでは null */
  formation: FormationId | null;
};

/** 確定した獲得選手 */
export type Acquisition = {
  participantId: string;
  /** formationSlots() の添字 */
  slot: number;
  playerId: string;
  round: number;
};

/** 競合1件ぶんの抽選結果 */
export type Lottery = {
  playerId: string;
  /** 指名した参加者（参加順） */
  candidateIds: string[];
  winnerId: string;
};

/** 一斉公開の内容。乱数はサーバーで引き、結果だけを配信する */
export type Reveal = {
  round: number;
  picks: { participantId: string; playerId: string }[];
  lotteries: Lottery[];
};

export type GameState = {
  phase: Phase;
  settings: RoomSettings;
  hostId: string;
  /** 参加順 */
  participants: Participant[];
  /** 現在のラウンド（1〜11）。ドラフト開始前は 0 */
  round: number;
  /** いま指名するべき参加者。ラウンドの最初は全員、再指名では抽選に負けた人だけ */
  pickerIds: string[];
  /** 確定した伏せ指名（参加者 ID → 選手 ID）。公開まではサーバーの外に出さない */
  pendingPicks: Record<string, string>;
  acquisitions: Acquisition[];
  /** revealing・lottery フェーズで表示する公開内容 */
  reveal: Reveal | null;
  /** ISO 8601。自動削除に使う */
  createdAt: string;
};

/** 判定に使う選手の情報（ドラフト開始時のスナップショット） */
export type CatalogPlayer = {
  id: string;
  clubId: string;
  /** 置けるポジション（主ポジションが先頭、経験ポジションが続く） */
  positions: readonly Position[];
};

export type Catalog = ReadonlyMap<string, CatalogPlayer>;

/** 0 以上 1 未満を返す乱数（テストでは固定の値を渡す） */
export type Rng = () => number;

export type GameError =
  // 参加・開始
  | "invalid_name"
  | "name_taken"
  | "room_full"
  | "already_joined"
  | "not_in_lobby"
  | "not_enough_participants"
  | "not_host"
  | "not_participant"
  | "cannot_kick_host"
  // フォーメーション
  | "invalid_formation"
  | "not_in_formation"
  | "formation_unfit"
  // 指名
  | "not_picking"
  | "not_your_turn"
  | "already_confirmed"
  | "unknown_player"
  | "already_taken"
  | "no_open_slot"
  | "club_limit"
  | "no_candidates"
  // 枠の移動
  | "invalid_move"
  // 進行
  | "not_ready"
  | "busy";

export type Result = { ok: true; state: GameState } | { ok: false; error: GameError };
