// クライアントと Worker で共有する HTTP API の型

import type { Club, Player, Position } from "./data";

/** 画面に出すクラブの情報 */
export type ClubSummary = Pick<Club, "id" | "name" | "shortName" | "tla" | "nameJa" | "logo" | "color">;

/** 画面に出す選手の情報（在籍中の選手のみ） */
export type PlayerSummary = Pick<
  Player,
  "id" | "clubId" | "name" | "nameJa" | "position" | "shirtNumber" | "nationality"
> & {
  nameJa: string;
  /** 置けるポジション（主ポジションが先頭、経験ポジションが続く） */
  positions: Position[];
};

/** GET /api/players のレスポンス */
export type PlayersResponse = {
  clubs: ClubSummary[];
  players: PlayerSummary[];
};

/** GET /api/health のレスポンス */
export type HealthResponse = {
  ok: true;
  /** サーバーの現在時刻（ISO 8601） */
  time: string;
};
