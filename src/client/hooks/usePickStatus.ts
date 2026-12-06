// 参加者から見た、選手ごとの指名できる・できないの判定（自分の指名と、ホストの代理指名で使う）
import { useMemo } from "react";
import { pickContext, type RoomView } from "../../game";
import type { PlayerSummary } from "../../shared/api";
import type { PlayerStatus } from "../components/PlayerList";
import type { Players } from "./usePlayers";

export function usePickStatus(view: RoomView, participantId: string, players: Players) {
  const ctx = useMemo(() => pickContext(view, participantId, players.catalog), [view, participantId, players]);
  const owners = useMemo(() => {
    const names = new Map(view.participants.map((p) => [p.id, p.name]));
    return new Map(view.acquisitions.map((a) => [a.playerId, names.get(a.participantId)]));
  }, [view]);
  const statusOf = (p: PlayerSummary): PlayerStatus => ({ blocker: ctx.blocker(p), ownerName: owners.get(p.id) });
  const openCount = { GK: ctx.open.GK.length, DF: ctx.open.DF.length, MF: ctx.open.MF.length, FW: ctx.open.FW.length };
  return { ctx, statusOf, openCount };
}
