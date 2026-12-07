// S5 の選手リスト（F5）。名前で検索し、ポジション・クラブで絞り込む。
// 指名できない選手も、理由を添えて選べない状態で表示する
import { useDeferredValue, useMemo, useState } from "react";
import { POSITIONS, type Position } from "../../shared/data";
import type { PlayerSummary } from "../../shared/api";
import type { PickBlocker } from "../../game";
import type { Players } from "../hooks/usePlayers";
import { ClubBadge } from "./ClubBadge";

/** 検索用に文字をそろえる（全角半角・大文字小文字・ひらがなカタカナ・中黒と空白の違いを無視する） */
export function searchKey(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60))
    .replace(/[\s・=＝.\-]/g, "");
}

export type PlayerStatus = { blocker: PickBlocker | null; ownerName?: string };

export function PlayerList({
  players,
  statusOf,
  openCount,
  selectedId,
  onSelect,
}: {
  players: Players;
  statusOf: (p: PlayerSummary) => PlayerStatus;
  /** ポジションごとの空き枠の数 */
  openCount: Record<Position, number>;
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [position, setPosition] = useState<Position | "ALL">("ALL");
  const [clubId, setClubId] = useState("");
  const [onlyAvailable, setOnlyAvailable] = useState(false);
  const deferredQuery = useDeferredValue(query);

  const keys = useMemo(
    () => new Map(players.list.map((p) => [p.id, searchKey(`${p.nameJa} ${p.name}`)])),
    [players.list],
  );

  const key = searchKey(deferredQuery);
  const rows = players.list
    // 経験ポジションも含めて絞り込む（例：MF を選ぶと、MF もできる FW の選手も出る）
    .filter((p) => position === "ALL" || p.positions.includes(position))
    .filter((p) => !clubId || p.clubId === clubId)
    .filter((p) => !key || keys.get(p.id)!.includes(key))
    .map((p) => ({ player: p, status: statusOf(p) }))
    .filter((r) => !onlyAvailable || r.status.blocker === null);

  return (
    <section className="flex flex-col gap-2">
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="選手名で検索（日本語・英語）"
        aria-label="選手名で検索"
        className="rounded-lg border border-slate-300 bg-white px-3 py-2"
      />
      <div className="grid grid-cols-5 gap-1">
        {(["ALL", ...POSITIONS] as const).map((pos) => (
          <button
            key={pos}
            type="button"
            onClick={() => setPosition(pos)}
            aria-pressed={position === pos}
            className="flex flex-col items-center justify-center rounded-lg border border-slate-300 bg-white py-1 text-sm leading-tight aria-pressed:border-emerald-600 aria-pressed:bg-emerald-600 aria-pressed:font-bold aria-pressed:text-white"
          >
            {pos === "ALL" ? "すべて" : pos}
            {pos !== "ALL" && <span className="text-[10px] opacity-75">空き{openCount[pos]}</span>}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <select
          value={clubId}
          onChange={(e) => setClubId(e.target.value)}
          aria-label="クラブで絞り込む"
          className="min-w-40 flex-1 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm"
        >
          <option value="">すべてのクラブ</option>
          {players.clubs.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nameJa}
            </option>
          ))}
        </select>
        <label className="flex shrink-0 items-center gap-1 text-sm">
          <input type="checkbox" checked={onlyAvailable} onChange={(e) => setOnlyAvailable(e.target.checked)} />
          指名できる選手だけ
        </label>
      </div>

      <p className="text-xs text-slate-500">{rows.length}人</p>
      <ul className="flex flex-col divide-y divide-slate-100 overflow-hidden rounded-xl bg-white shadow-sm">
        {rows.map(({ player: p, status }) => {
          const disabled = status.blocker !== null;
          const selected = selectedId === p.id;
          return (
            <li key={p.id}>
              <button
                disabled={disabled}
                onClick={() => onSelect(p.id)}
                className={`flex w-full items-center gap-2 px-3 py-2 text-left ${selected ? "bg-emerald-50 ring-2 ring-emerald-600 ring-inset" : ""} ${disabled ? "opacity-45" : "hover:bg-slate-50"}`}
              >
                <ClubBadge club={players.club(p.clubId)} size={28} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-bold">{p.nameJa}</span>
                  <span className="truncate text-xs text-slate-500">
                    {p.name}
                    {p.shirtNumber !== null && `・#${p.shirtNumber}`}
                  </span>
                </span>
                {disabled && <span className="shrink-0 text-xs text-slate-600">{blockerLabel(status)}</span>}
                <span className="flex w-9 shrink-0 flex-col items-center rounded bg-slate-100 py-0.5 text-xs font-bold text-slate-700">
                  {p.position}
                  {p.positions.length > 1 && (
                    <span className="text-[9px] font-normal text-slate-500" title="経験ポジション（この枠にも置けます）">
                      {p.positions.slice(1).join("・")}
                    </span>
                  )}
                </span>
              </button>
            </li>
          );
        })}
        {rows.length === 0 && <li className="p-4 text-center text-sm text-slate-500">見つかりませんでした</li>}
      </ul>
    </section>
  );
}

function blockerLabel(status: PlayerStatus): string {
  switch (status.blocker) {
    case "already_taken":
      return status.ownerName ? `${status.ownerName}が獲得` : "獲得済み";
    case "no_open_slot":
      return "枠なし";
    case "club_limit":
      return "チーム上限";
    default:
      return "選べません";
  }
}
