// S5 の選手リスト（F5）。名前で検索し、ポジション・クラブで絞り込む。
// 獲得済み・枠なし・チーム上限などで指名できない選手は出さない
import { useDeferredValue, useMemo, useState } from "react";
import { POSITIONS, type Position } from "../../shared/data";
import type { PlayerSummary } from "../../shared/api";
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

export function PlayerList({
  players,
  canPick,
  openCount,
  selectedId,
  onSelect,
}: {
  players: Players;
  /** 指名できる選手か（できない選手はリストに出さない） */
  canPick: (p: PlayerSummary) => boolean;
  /** ポジションごとの空き枠の数 */
  openCount: Record<Position, number>;
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [position, setPosition] = useState<Position | "ALL">("ALL");
  const [clubId, setClubId] = useState("");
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
    .filter(canPick);

  return (
    <section className="flex flex-col gap-2">
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="選手名で検索（日本語・英語）"
        aria-label="選手名で検索"
        className="rounded-lg border border-hairline bg-ink-2 px-3 py-2"
      />
      <div className="grid grid-cols-5 gap-1">
        {(["ALL", ...POSITIONS] as const).map((pos) => (
          <button
            key={pos}
            type="button"
            onClick={() => setPosition(pos)}
            aria-pressed={position === pos}
            className="flex flex-col items-center justify-center rounded-lg border border-hairline bg-ink-2 py-1 text-sm leading-tight transition-colors duration-150 aria-pressed:border-white/40 aria-pressed:bg-ink-3 aria-pressed:font-bold"
          >
            {pos === "ALL" ? "すべて" : pos}
            {pos !== "ALL" && <span className="text-2xs text-ink-sub">空き{openCount[pos]}</span>}
          </button>
        ))}
      </div>
      <select
        value={clubId}
        onChange={(e) => setClubId(e.target.value)}
        aria-label="クラブで絞り込む"
        className="rounded-lg border border-hairline bg-ink-2 px-2 py-1.5 text-sm"
      >
        <option value="">すべてのクラブ</option>
        {players.clubs.map((c) => (
          <option key={c.id} value={c.id}>
            {c.nameJa}
          </option>
        ))}
      </select>

      <p className="text-xs text-ink-sub">指名できる選手 {rows.length}人</p>
      <ul className="flex flex-col divide-y divide-hairline overflow-hidden rounded-xl bg-ink-2 ring-1 ring-hairline ring-inset">
        {rows.map((p) => {
          const selected = selectedId === p.id;
          return (
            <li key={p.id}>
              <button
                onClick={() => onSelect(p.id)}
                className={`flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-ink-3 ${selected ? "bg-ink-3 ring-2 ring-volt ring-inset" : ""}`}
              >
                <ClubBadge club={players.club(p.clubId)} size={28} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-bold">{p.nameJa}</span>
                  <span className="truncate text-xs text-ink-sub">
                    {p.name}
                    {p.shirtNumber !== null && `・#${p.shirtNumber}`}
                  </span>
                </span>
                <span className="flex w-9 shrink-0 flex-col items-center rounded bg-ink-3 py-0.5 text-xs font-bold text-white">
                  {p.position}
                  {p.positions.length > 1 && (
                    <span className="text-2xs font-normal text-ink-sub" title="経験ポジション（この枠にも置けます）">
                      {p.positions.slice(1).join("・")}
                    </span>
                  )}
                </span>
              </button>
            </li>
          );
        })}
        {rows.length === 0 && <li className="p-4 text-center text-sm text-ink-sub">指名できる選手が見つかりませんでした</li>}
      </ul>
    </section>
  );
}
