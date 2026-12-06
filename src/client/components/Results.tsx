// S7：結果（F10・F11）。全員の11人をピッチに並べ、自分の11人を画像にして保存・シェアする
import { useState } from "react";
import { Link } from "react-router";
import type { RoomView } from "../../game";
import type { Players } from "../hooks/usePlayers";
import { useSlotMover } from "../hooks/useSlotMover";
import { ShareImageSheet } from "./ShareImageSheet";
import { Pitch } from "./Pitch";
import { Button, Credits } from "./ui";

export function Results({
  view,
  players,
  onMove,
}: {
  view: RoomView;
  players: Players | null;
  onMove: (from: number, to: number) => void;
}) {
  const [sharing, setSharing] = useState(false);
  const mover = useSlotMover(view, players, onMove);
  // 自分のチームを先頭に並べる
  const ordered = [...view.participants].sort((a, b) => Number(b.id === view.meId) - Number(a.id === view.meId));
  const me = view.participants.find((p) => p.id === view.meId);

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-6 px-4 py-6">
      <header>
        <p className="text-sm text-slate-500">イレブン会議</p>
        <h1 className="text-2xl font-bold">ドラフト結果</h1>
      </header>

      {!players ? (
        <p className="py-8 text-center text-slate-500">選手データを読み込んでいます…</p>
      ) : (
        ordered.map((p) => {
          const acquisitions = view.acquisitions.filter((a) => a.participantId === p.id);
          return (
            <section key={p.id} className="flex flex-col gap-2">
              <h2 className="flex items-baseline gap-2 font-bold">
                <span className="truncate text-lg">{p.name}</span>
                {p.id === view.meId && <span className="text-xs font-normal text-slate-500">（あなた）</span>}
                <span className="ml-auto text-sm font-normal text-slate-500">{p.formation}</span>
              </h2>
              {p.formation && (
                <Pitch
                  formation={p.formation}
                  acquisitions={acquisitions}
                  players={players}
                  mover={p.id === view.meId ? mover : undefined}
                />
              )}
              {p.id === view.meId && mover && (
                <p className="-mt-1 text-center text-xs text-slate-500">
                  {mover.hint}（画像にもこの並びで入ります）
                </p>
              )}
              {p.id === view.meId && (
                <Button onClick={() => setSharing(true)} disabled={!p.formation}>
                  自分の11人を画像にする
                </Button>
              )}
              <details className="rounded-lg bg-white px-3 py-2 text-sm shadow-sm">
                <summary className="cursor-pointer text-slate-600">ラウンドごとの獲得</summary>
                <ol className="mt-2 flex flex-col gap-1">
                  {[...acquisitions]
                    .sort((a, b) => a.round - b.round)
                    .map((a) => {
                      const player = players.player(a.playerId);
                      return (
                        <li key={a.playerId} className="flex gap-2">
                          <span className="w-8 shrink-0 text-slate-400">R{a.round}</span>
                          <span className="w-7 shrink-0 text-xs leading-5 font-bold text-slate-500">
                            {player?.position}
                          </span>
                          <span className="truncate">{player?.nameJa ?? a.playerId}</span>
                          <span className="ml-auto shrink-0 text-xs leading-5 text-slate-400">
                            {player && players.club(player.clubId)?.nameJa}
                          </span>
                        </li>
                      );
                    })}
                </ol>
              </details>
            </section>
          );
        })
      )}

      <Link to="/" className="text-center text-emerald-700 underline">
        新しいルームを作る
      </Link>
      <Credits />

      {sharing && me?.formation && players && (
        <ShareImageSheet
          team={{
            name: me.name,
            formation: me.formation,
            acquisitions: view.acquisitions.filter((a) => a.participantId === me.id),
          }}
          players={players}
          onClose={() => setSharing(false)}
        />
      )}
    </main>
  );
}
