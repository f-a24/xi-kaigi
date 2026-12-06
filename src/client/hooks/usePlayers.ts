// ルームに保存された選手・クラブ一覧（S5 の選手リスト・ピッチ・公開カードで使う）
import { useEffect, useMemo, useState } from "react";
import type { Catalog } from "../../game";
import type { ClubSummary, PlayerSummary, PlayersResponse } from "../../shared/api";
import { api } from "../lib/api";

export type Players = {
  list: PlayerSummary[];
  clubs: ClubSummary[];
  player: (id: string) => PlayerSummary | undefined;
  club: (id: string) => ClubSummary | undefined;
  /** 指名できるかの判定（src/game/rules）に渡す形 */
  catalog: Catalog;
};

const RETRY_MS = 3000;

/** enabled が true になったら読み込む。失敗したら少し待って読み直す */
export function usePlayers(roomId: string, enabled: boolean): Players | null {
  const [data, setData] = useState<PlayersResponse | null>(null);

  useEffect(() => {
    if (!enabled || data) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      const result = await api.getPlayers(roomId);
      if (cancelled) return;
      if (result.ok) setData(result.value);
      else timer = setTimeout(load, RETRY_MS);
    };
    void load();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [roomId, enabled, data]);

  return useMemo(() => {
    if (!data) return null;
    // 経験ポジションに対応する前に保存されたルームでは positions がないので、主ポジションだけにする
    const list = data.players.map((p) => (p.positions ? p : { ...p, positions: [p.position] }));
    const players = new Map(list.map((p) => [p.id, p]));
    const clubs = new Map(data.clubs.map((c) => [c.id, c]));
    return {
      list,
      clubs: data.clubs,
      player: (id) => players.get(id),
      club: (id) => clubs.get(id),
      catalog: players,
    };
  }, [data]);
}
