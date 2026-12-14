// S6：一斉公開と抽選（F7・F8）。S5 の上に重ねて表示する。
// 抽選の結果はサーバーが決めて配信済みなので、演出はその結果に合わせて止めるだけ（全員が同じ動きを見る）
import { useEffect, useState } from "react";
import type { Lottery, RoomView } from "../../game";
import { LOTTERY_MS } from "../../shared/room";
import type { Players } from "../hooks/usePlayers";
import { ClubBadge } from "./ClubBadge";
import { Dialog } from "./ui";

/** カードを1枚めくるごとの間隔 */
const FLIP_INTERVAL_MS = 350;
/** ルーレットが止まるまでの時間（残りは結果を見せる） */
const SPIN_MS = LOTTERY_MS * 0.65;
/** ルーレットで最低限まわすコマ数 */
const MIN_SPIN_STEPS = 16;

/** 表示してからの経過時間（ミリ秒）。key を変えると0から数え直す */
function useElapsed(): number {
  const [start] = useState(() => performance.now());
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    let frame = requestAnimationFrame(function tick(now) {
      setElapsed(now - start);
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [start]);
  return elapsed;
}

export function RevealOverlay({ view, players }: { view: RoomView; players: Players | null }) {
  const reveal = view.reveal;
  if (!reveal || (view.phase !== "revealing" && view.phase !== "lottery")) return null;
  const isRepick = reveal.picks.length < view.participants.length;

  // 演出はサーバーが時間で進めるので、自分では閉じられないモーダルにする（背面の操作もできない）
  return (
    <Dialog
      closedBy="none"
      labelledBy="reveal-title"
      className="m-auto w-[calc(100%-2rem)] max-w-md bg-transparent p-0 text-white outline-none backdrop:bg-ink/85 backdrop:backdrop-blur-sm"
    >
      <div className="flex flex-col gap-4">
        <h2 id="reveal-title" className="text-center text-lg font-bold">
          ラウンド {reveal.round}
          {isRepick ? " 再指名" : ""}
          {view.phase === "revealing" ? " 一斉公開" : " 抽選"}
        </h2>
        {view.phase === "revealing" ? (
          <RevealCards key={`r${reveal.round}-${reveal.picks.length}`} view={view} players={players} />
        ) : (
          <Lotteries key={`l${reveal.round}-${reveal.picks.length}`} view={view} players={players} />
        )}
      </div>
    </Dialog>
  );
}

function RevealCards({ view, players }: { view: RoomView; players: Players | null }) {
  const reveal = view.reveal!;
  const elapsed = useElapsed();
  const conflicted = new Set(reveal.lotteries.map((l) => l.playerId));
  const verdictAt = reveal.picks.length * FLIP_INTERVAL_MS + 600;

  return (
    <ul className="grid grid-cols-2 gap-2">
      {reveal.picks.map((pick, i) => {
        const name = view.participants.find((p) => p.id === pick.participantId)?.name ?? "（退出）";
        const player = players?.player(pick.playerId);
        const conflict = conflicted.has(pick.playerId);
        return (
          <li key={pick.participantId} className="flex flex-col gap-1">
            <span className="truncate text-center text-sm text-ink-mute">{name}</span>
            <div
              className={`flex animate-flip-in flex-col items-center gap-1 rounded-xl bg-ink-2 p-3 text-white ring-inset ${elapsed >= verdictAt ? (conflict ? "ring-2 ring-rose-500" : "ring-2 ring-volt") : "ring-1 ring-hairline"}`}
              style={{ animationDelay: `${i * FLIP_INTERVAL_MS}ms` }}
            >
              <ClubBadge club={player ? players?.club(player.clubId) : undefined} size={36} />
              <span className="line-clamp-2 text-center font-bold leading-tight">{player?.nameJa ?? "…"}</span>
              <span className="text-xs text-ink-sub">{player?.position}</span>
            </div>
            {elapsed >= verdictAt && (
              <span
                className={`animate-pop text-center text-sm font-bold ${conflict ? "text-rose-300" : "text-volt"}`}
              >
                {conflict ? "競合 → 抽選" : "獲得"}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function Lotteries({ view, players }: { view: RoomView; players: Players | null }) {
  const lotteries = view.reveal!.lotteries;
  const elapsed = useElapsed();
  const index = Math.min(Math.floor(elapsed / LOTTERY_MS), lotteries.length - 1);
  const lottery = lotteries[index]!;
  return (
    <>
      {lotteries.length > 1 && (
        <p className="text-center text-sm text-ink-mute">
          {index + 1} / {lotteries.length}
        </p>
      )}
      <Roulette
        key={lottery.playerId}
        lottery={lottery}
        view={view}
        players={players}
        elapsed={elapsed - index * LOTTERY_MS}
      />
    </>
  );
}

/**
 * 候補者を順に光らせ、だんだん遅くして当選者で止める。
 * 回っている間は枠線だけを動かし、面の明るさは変えない（1 秒に 3 回を超える明滅は発作を起こすおそれがあるため）。
 * 黄緑の面で塗るのは、止まった当選者だけ。
 * 動きは抽選結果だけから決まるので、どの端末でも同じになる
 */
export function rouletteIndex(lottery: Lottery, elapsed: number): number {
  const n = lottery.candidateIds.length;
  const winner = lottery.candidateIds.indexOf(lottery.winnerId);
  const totalSteps = Math.ceil(MIN_SPIN_STEPS / n) * n + winner;
  const t = Math.min(Math.max(elapsed / SPIN_MS, 0), 1);
  // ease-out（3乗）で減速する
  const step = Math.floor(totalSteps * (1 - (1 - t) ** 3));
  return Math.min(step, totalSteps) % n;
}

function Roulette({
  lottery,
  view,
  players,
  elapsed,
}: {
  lottery: Lottery;
  view: RoomView;
  players: Players | null;
  elapsed: number;
}) {
  const player = players?.player(lottery.playerId);
  const highlighted = rouletteIndex(lottery, elapsed);
  const done = elapsed >= SPIN_MS;

  return (
    <div className="flex flex-col items-center gap-4">
      <div className="flex flex-col items-center gap-1 rounded-xl bg-ink-2 px-6 py-3 text-white ring-1 ring-hairline ring-inset">
        <ClubBadge club={player ? players?.club(player.clubId) : undefined} size={40} />
        <span className="font-bold">{player?.nameJa ?? "…"}</span>
        <span className="text-xs text-ink-sub">を獲得するのは…</span>
      </div>
      <ul className="flex w-full flex-col gap-2">
        {lottery.candidateIds.map((id, i) => {
          const name = view.participants.find((p) => p.id === id)?.name ?? "（退出）";
          const on = i === highlighted;
          const isWinner = done && id === lottery.winnerId;
          return (
            <li
              key={id}
              className={`flex items-center justify-between rounded-lg px-4 py-3 text-lg font-bold transition-colors duration-75 ${isWinner ? "animate-pop bg-volt text-ink" : on ? "bg-ink-3 text-white ring-2 ring-volt ring-inset" : "bg-ink-2 text-white"} ${done && !isWinner ? "opacity-40" : ""}`}
            >
              <span className="truncate">{name}</span>
              {done && <span className="shrink-0 text-sm">{isWinner ? "獲得" : "再指名へ"}</span>}
            </li>
          );
        })}
      </ul>
      {/* 読み上げ環境には、回っている途中ではなく、止まった結果だけを伝える */}
      <p role="status" className="sr-only">
        {done
          ? `${player?.nameJa ?? "選手"}は${view.participants.find((p) => p.id === lottery.winnerId)?.name ?? "（退出）"}さんが獲得しました`
          : ""}
      </p>
    </div>
  );
}
