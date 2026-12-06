// ゲームロジックのテスト用ヘルパー
import type { Position } from "../../src/shared/data";
import {
  chooseFormation,
  createRoom,
  join,
  start,
  type Catalog,
  type CatalogPlayer,
  type ClubLimit,
  type FormationId,
  type GameState,
  type Result,
} from "../../src/game";

/** 成功した結果から状態を取り出す。失敗ならテストを落とす */
export function unwrap(result: Result): GameState {
  if (!result.ok) throw new Error(`失敗しました：${result.error}`);
  return result.state;
}

/** 失敗した結果からエラーを取り出す */
export function errorOf(result: Result): string | null {
  return result.ok ? null : result.error;
}

/** 固定の値を順に返す乱数（使い切ったら最後の値を返し続ける） */
export function fixedRng(...values: number[]) {
  let i = 0;
  return () => values[Math.min(i++, values.length - 1)]!;
}

/** クラブ c1〜c{clubs} に、ポジションごとに決まった人数の選手がいるカタログ（ID は「c1-GK-1」の形） */
export function makeCatalog(
  clubs = 10,
  perClub: Record<Position, number> = { GK: 2, DF: 6, MF: 6, FW: 4 },
): Catalog {
  const players: CatalogPlayer[] = [];
  for (let c = 1; c <= clubs; c++) {
    for (const position of ["GK", "DF", "MF", "FW"] as const) {
      for (let n = 1; n <= perClub[position]; n++) {
        players.push({ id: `c${c}-${position}-${n}`, clubId: `c${c}`, positions: [position] });
      }
    }
  }
  return new Map(players.map((p) => [p.id, p]));
}

export function catalogOf(players: CatalogPlayer[]): Catalog {
  return new Map(players.map((p) => [p.id, p]));
}

/** ロビーで ids の全員が参加した状態（先頭がホスト） */
export function lobby(ids: string[], clubLimit: ClubLimit = 2): GameState {
  let state = unwrap(
    createRoom({ hostId: ids[0]!, hostName: ids[0]!, settings: { clubLimit }, now: new Date("2026-12-06T00:00:00Z") }),
  );
  for (const id of ids.slice(1)) state = unwrap(join(state, { id, name: id }));
  return state;
}

/** 全員がフォーメーションを選び終え、ラウンド1の指名を待っている状態 */
export function picking(ids: string[], opts: { clubLimit?: ClubLimit; formation?: FormationId } = {}): GameState {
  let state = unwrap(start(lobby(ids, opts.clubLimit), ids[0]!));
  for (const id of ids) state = unwrap(chooseFormation(state, id, opts.formation ?? "4-3-3"));
  return state;
}
