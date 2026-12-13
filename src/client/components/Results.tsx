// S7：結果（F10・F11）。全員の11人をピッチに並べ、自分の11人を画像にして保存・シェアする
import { useState } from "react";
import { Link } from "react-router";
import type { RoomView } from "../../game";
import type { Players } from "../hooks/usePlayers";
import { useSlotMover } from "../hooks/useSlotMover";
import { ShareImageSheet } from "./ShareImageSheet";
import { Pitch } from "./Pitch";
import { Button, Credits, Masthead } from "./ui";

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
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-6 px-4 py-8">
      <Masthead title="ドラフト結果" />

      {!players ? (
        <p className="py-8 text-center text-ink-sub">選手データを読み込んでいます…</p>
      ) : (
        ordered.map((p) => {
          const acquisitions = view.acquisitions.filter((a) => a.participantId === p.id);
          return (
            <section key={p.id} className="flex flex-col gap-2">
              <h2 className="flex items-baseline gap-2 font-bold">
                <span className="truncate text-lg">{p.name}</span>
                {p.id === view.meId && <span className="text-xs font-normal text-ink-sub">（あなた）</span>}
                <span className="ml-auto text-sm font-normal text-ink-sub">{p.formation}</span>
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
                <p className="-mt-1 text-center text-xs text-ink-sub">
                  {mover.hint}（画像にもこの並びで入ります）
                </p>
              )}
              {p.id === view.meId && (
                <Button onClick={() => setSharing(true)} disabled={!p.formation}>
                  自分の11人を画像にする
                </Button>
              )}
              <details className="rounded-lg bg-ink-2 px-3 py-2 text-sm">
                <summary className="cursor-pointer text-ink-sub">ラウンドごとの獲得</summary>
                <ol className="mt-2 flex flex-col gap-1">
                  {[...acquisitions]
                    .sort((a, b) => a.round - b.round)
                    .map((a) => {
                      const player = players.player(a.playerId);
                      return (
                        <li key={a.playerId} className="flex gap-2">
                          <span className="w-8 shrink-0 text-ink-mute">R{a.round}</span>
                          <span className="w-7 shrink-0 text-xs leading-5 font-bold text-ink-sub">
                            {player?.position}
                          </span>
                          <span className="truncate">{player?.nameJa ?? a.playerId}</span>
                          <span className="ml-auto shrink-0 text-xs leading-5 text-ink-mute">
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

      <Link to="/" className="text-center text-white underline">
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
