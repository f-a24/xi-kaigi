// フォーメーションどおりに枠を並べたピッチ（S5 の自分のチーム・チーム一覧、S7 の結果でも使う）
import { formationSlots, type Acquisition, type FormationId } from "../../game";
import type { Players } from "../hooks/usePlayers";
import type { SlotMover } from "../hooks/useSlotMover";
import { ClubBadge } from "./ClubBadge";

/**
 * 枠の番号を、ピッチの横一列ごとに分ける（前線が上、GK が下）。
 * フォーメーションの数字（4-2-3-1 なら 4・2・3・1）を、GK の次の枠から順に割り当てる
 */
export function pitchRows(formation: FormationId): number[][] {
  const rows: number[][] = [[0]];
  let slot = 1;
  for (const size of formation.split("-").map(Number)) {
    rows.push(Array.from({ length: size }, () => slot++));
  }
  return rows.reverse();
}

export function Pitch({
  formation,
  acquisitions,
  players,
  size = "md",
  mover,
}: {
  formation: FormationId;
  /** この参加者の獲得選手 */
  acquisitions: Acquisition[];
  players: Players | null;
  size?: "sm" | "md";
  /** 渡すと、枠をタップして選手を動かせるようにする（自分のチームだけ） */
  mover?: SlotMover;
}) {
  const positions = formationSlots(formation);
  const bySlot = new Map(acquisitions.map((a) => [a.slot, a.playerId]));
  const small = size === "sm";

  return (
    <div
      className={`relative flex flex-col justify-around overflow-hidden rounded-xl bg-gradient-to-b from-emerald-600 to-emerald-700 ${small ? "gap-1 px-1 py-2" : "gap-2 px-2 py-3"}`}
    >
      {/* センターライン・センターサークル・ペナルティエリア */}
      <div className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-white/25" />
      <div className="pointer-events-none absolute top-1/2 left-1/2 aspect-square w-[30%] -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/25" />
      <div className="pointer-events-none absolute top-1/2 left-1/2 size-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/40" />
      <div className="pointer-events-none absolute inset-x-1/4 bottom-0 h-[14%] border border-b-0 border-white/25" />
      {pitchRows(formation).map((row, i) => (
        <div key={i} className="relative flex justify-around">
          {row.map((slot) => {
            const playerId = bySlot.get(slot);
            const player = playerId ? players?.player(playerId) : undefined;
            const selected = mover?.selected === slot;
            const target = mover?.targets.has(slot) ?? false;
            const Slot = mover ? "button" : "div";
            return (
              <Slot
                key={slot}
                {...(mover && {
                  type: "button" as const,
                  onClick: () => mover.onSlotClick(slot),
                  "aria-label": `${positions[slot]}の枠${player ? `（${player.nameJa}）` : "（空き）"}${target ? "：ここへ動かす" : ""}`,
                  "aria-pressed": selected,
                })}
                className={`flex max-w-16 min-w-0 flex-1 flex-col items-center rounded-lg py-0.5 ${selected ? "bg-amber-300/40 ring-2 ring-amber-300" : target ? "animate-pulse bg-white/20 ring-2 ring-white/80" : ""}`}
              >
                {playerId ? (
                  <ClubBadge club={player ? players?.club(player.clubId) : undefined} size={small ? 22 : 30} />
                ) : (
                  <span
                    className={`flex items-center justify-center rounded-full border border-dashed border-white/70 font-bold text-white/80 ${small ? "size-[22px] text-[9px]" : "size-[30px] text-[10px]"}`}
                  >
                    {positions[slot]}
                  </span>
                )}
                <span
                  className={`mt-0.5 line-clamp-2 text-center leading-tight text-white drop-shadow ${small ? "text-[9px]" : "text-[11px]"}`}
                >
                  {playerId ? (player?.nameJa ?? "…") : ""}
                </span>
              </Slot>
            );
          })}
        </div>
      ))}
    </div>
  );
}
