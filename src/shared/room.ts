// ルームの HTTP API と WebSocket のメッセージの型（クライアントと Worker で共有）
import type { ClubLimit, FormationId, GameError, Phase, RoomSettings, RoomView } from "../game";

/** ルーム ID：紛らわしい文字（0・1・l・o）を除いた小文字英数字10文字 */
export const ROOM_ID_ALPHABET = "abcdefghijkmnpqrstuvwxyz23456789";
export const ROOM_ID_PATTERN = /^[a-km-np-z2-9]{10}$/;

/** ルームの API で返すエラー（ゲームのエラーに、ルーム固有のものを加える） */
export type RoomError = GameError | "room_not_found" | "invalid_request" | "unauthorized" | "kicked" | "server_error";

/** ルームを残しておく期間（作成からこの日数が経ったら削除する：F13） */
export const ROOM_RETENTION_DAYS = 30;
export const ROOM_RETENTION_MS = ROOM_RETENTION_DAYS * 24 * 60 * 60 * 1000;

// ---------------------------------------------------------------------------
// HTTP API

/** POST /api/rooms のリクエスト（F1） */
export type CreateRoomRequest = {
  name: string;
  clubLimit: ClubLimit;
};

/** POST /api/rooms/:roomId/join のリクエスト（F2） */
export type JoinRoomRequest = {
  name: string;
};

/**
 * ルーム作成・参加のレスポンス。
 * token は本人であることの証明で、localStorage にだけ保存し、ほかの参加者には見せない
 */
export type MembershipResponse = {
  roomId: string;
  participantId: string;
  token: string;
};

/** GET /api/rooms/:roomId のレスポンス（参加画面 S2 で使う） */
export type RoomSummary = {
  roomId: string;
  phase: Phase;
  settings: RoomSettings;
  hostName: string;
  participantNames: string[];
  /** 参加できるか（ロビーにいて満員でない） */
  joinable: boolean;
};

export type ErrorResponse = { error: RoomError };

// ---------------------------------------------------------------------------
// WebSocket（GET /api/rooms/:roomId/ws）

/** クライアント → サーバー */
export type ClientMessage =
  /** 接続直後に送る。token が正しければ、その参加者として状態が届く */
  | { type: "hello"; token: string }
  /** ホストがドラフトを開始する（F3） */
  | { type: "start" }
  /** フォーメーションを選ぶ（F4）。全員が選び終えるまでは選び直せる。指名中も、確定前なら変えられる */
  | { type: "formation"; formation: FormationId }
  /** 伏せて指名を確定する（F6・F9） */
  | { type: "pick"; playerId: string }
  /** 獲得した選手を別の枠に動かす（空き枠へ移す、または入れ替える） */
  | { type: "move"; from: number; to: number }
  /** ホストが代わりに指名を確定する（F15）。playerId が null なら指名できる選手からランダムに選ぶ */
  | { type: "proxyPick"; targetId: string; playerId: string | null }
  /** ホストが参加者をルームから外す（F15） */
  | { type: "kick"; targetId: string };

/** サーバー → クライアント */
export type ServerMessage =
  /** 状態をまるごと送る（接続時と、状態が変わるたび） */
  | { type: "state"; view: RoomView }
  | { type: "error"; error: RoomError };

// ---------------------------------------------------------------------------
// 公開・抽選の演出の長さ（F7・F8）
// サーバーはこの時間が経ったら次のフェーズに進め、クライアントはこの時間に収まるように演出する

/** 指名カードを一斉にめくる時間 */
export const REVEAL_MS = 4000;
/** 抽選1件ぶんのルーレットの時間（競合が複数あれば順番に回す） */
export const LOTTERY_MS = 5500;

/** いまのフェーズの演出が終わるまでの時間 */
export function presentationMs(view: Pick<RoomView, "phase" | "reveal">): number {
  if (view.phase === "revealing") return REVEAL_MS;
  if (view.phase === "lottery") return LOTTERY_MS * (view.reveal?.lotteries.length ?? 0);
  return 0;
}

/** WebSocket を開いたまま保つためのメッセージ（サーバーは自動で応答する） */
export const PING = "ping";
export const PONG = "pong";
