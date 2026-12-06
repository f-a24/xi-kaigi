// 自分のピッチで、獲得した選手をタップして別の枠に動かす（SPEC §3.2）
// 1回目のタップで選手を選び、2回目のタップで動かす先の枠を選ぶ
import { useMemo, useState } from "react";
import { movableSlots, type RoomView } from "../../game";
import type { Players } from "./usePlayers";

export type SlotMover = {
  /** 選んでいる枠（選手がいる枠） */
  selected: number | null;
  /** 選んでいる選手を動かせる枠 */
  targets: ReadonlySet<number>;
  onSlotClick: (slot: number) => void;
  /** ピッチの下に出す説明 */
  hint: string;
};

export function useSlotMover(
  view: RoomView,
  players: Players | null,
  move: (from: number, to: number) => void,
): SlotMover | undefined {
  const [selected, setSelected] = useState<number | null>(null);
  const mine = view.acquisitions.filter((a) => a.participantId === view.meId);
  const filled = new Set(mine.map((a) => a.slot));
  // 選んでいた選手がいなくなった（キックなどで）ら、選択を外す
  const current = selected !== null && filled.has(selected) ? selected : null;

  const targets = useMemo(
    () => new Set(current !== null && players ? movableSlots(view, view.meId, current, players.catalog) : []),
    [current, view, players],
  );

  if (!players || mine.length === 0) return undefined;

  const onSlotClick = (slot: number) => {
    if (current !== null && targets.has(slot)) {
      move(current, slot);
      setSelected(null);
    } else if (slot === current || !filled.has(slot)) {
      setSelected(null);
    } else {
      setSelected(slot);
    }
  };

  const hint =
    current === null
      ? "選手をタップすると、ほかの枠へ動かせます"
      : targets.size > 0
        ? "光っている枠をタップすると移動します（選手がいれば入れ替え）"
        : "この選手を動かせる枠はありません";

  return { selected: current, targets, onSlotClick, hint };
}
