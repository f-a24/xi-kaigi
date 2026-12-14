// S5：ドラフト（F5・F6・F9）。自分のピッチと選手リストから、伏せて指名を確定する
import { useState } from "react";
import { FORMATION_IDS, refitSlots, ROUNDS, type FormationId, type RoomView } from "../../game";
import { usePickStatus } from "../hooks/usePickStatus";
import { useSlotMover } from "../hooks/useSlotMover";
import type { Players } from "../hooks/usePlayers";
import { ClubBadge } from "./ClubBadge";
import { MiniPitch } from "./FormationSelect";
import { HostActionSheet, type HostOperations } from "./HostActions";
import { Pitch } from "./Pitch";
import { PlayerList } from "./PlayerList";
import { Button } from "./ui";

type Tab = "pick" | "teams";

export function Draft({
  view,
  players,
  onPick,
  onMove,
  onFormation,
  host,
}: {
  view: RoomView;
  players: Players | null;
  onPick: (playerId: string) => void;
  onMove: (from: number, to: number) => void;
  onFormation: (formation: FormationId) => void;
  host: HostOperations;
}) {
  const [tab, setTab] = useState<Tab>("pick");
  const me = view.participants.find((p) => p.id === view.meId);
  const isRepick = view.phase === "picking" && view.pickerIds.length < view.participants.length;

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-3 px-4 pb-32">
      {/* 濃紺の帯：ラウンドを大きく出し、その下に全員の状況を並べる */}
      <header className="-mx-4 border-b border-hairline bg-ink text-white">
        <div className="flex items-end justify-between px-4 pt-4 pb-3">
          <h1>
            <span className="block text-xs text-ink-sub">ラウンド</span>
            <span className="font-num text-5xl leading-none font-extrabold tabular-nums">
              {String(view.round).padStart(2, "0")}
            </span>
            <span className="font-num text-2xl font-semibold text-ink-sub"> / {ROUNDS}</span>
          </h1>
          {isRepick && <span className="rounded-md bg-volt px-2 py-0.5 text-sm font-bold text-ink">再指名</span>}
        </div>
        <ParticipantStatus view={view} players={players} host={host} />
      </header>

      <div className="grid grid-cols-2 rounded-lg bg-ink-2 p-1 text-sm font-bold ring-1 ring-hairline ring-inset">
        {(
          [
            ["pick", "指名する"],
            ["teams", "みんなのチーム"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            aria-pressed={tab === id}
            className="rounded-md py-1.5 text-ink-sub transition-colors duration-150 hover:text-white aria-pressed:bg-ink-3 aria-pressed:text-white"
          >
            {label}
          </button>
        ))}
      </div>

      {!players ? (
        <p className="py-8 text-center text-ink-sub">選手データを読み込んでいます…</p>
      ) : tab === "pick" ? (
        me?.formation && (
          <PickPanel view={view} players={players} onPick={onPick} onMove={onMove} onFormation={onFormation} />
        )
      ) : (
        <TeamsPanel view={view} players={players} />
      )}
    </main>
  );
}

/** 参加者ごとの確定状況と接続状態（誰を指名したかは出さない） */
function ParticipantStatus({ view, players, host }: { view: RoomView; players: Players | null; host: HostOperations }) {
  const [target, setTarget] = useState<string | null>(null);
  const isHost = view.meId === view.hostId;
  return (
    <>
    {target && (
      <HostActionSheet view={view} players={players} targetId={target} host={host} onClose={() => setTarget(null)} />
    )}
    {/* 区切り線だけで並べる。自分の欄だけ黄緑にする */}
    <ul className="grid grid-cols-2 gap-px border-t border-hairline bg-hairline">
      {view.participants.map((p) => {
        const picking = view.phase === "picking" && view.pickerIds.includes(p.id);
        const isMe = p.id === view.meId;
        return (
          <li
            key={p.id}
            className={`flex items-center gap-1.5 px-3 py-2 text-sm ${isMe ? "bg-volt text-ink" : "bg-ink text-white"}`}
          >
            <span
              className={`size-2 shrink-0 rounded-full ${p.connected ? "bg-ok" : isMe ? "bg-ink/30" : "bg-ink-line"}`}
              title={p.connected ? "接続中" : "未接続"}
            />
            <span className="min-w-0 flex-1 truncate font-bold">
              {p.name}
              {isMe && <span className="text-xs font-normal">（自分）</span>}
            </span>
            <span
              className={`shrink-0 text-xs font-bold ${isMe ? "" : !picking ? "text-ink-sub" : p.confirmed ? "text-volt" : "text-white"}`}
            >
              {!picking ? "待機" : p.confirmed ? "確定" : "考え中"}
            </span>
            {isHost && !isMe && (
              <button
                onClick={() => setTarget(p.id)}
                aria-label={`${p.name}さんへの操作`}
                className="-my-1 -mr-1 shrink-0 rounded-sm px-1.5 text-lg leading-none text-ink-sub hover:bg-ink-2"
              >
                ⋯
              </button>
            )}
          </li>
        );
      })}
    </ul>
    </>
  );
}

function PickPanel({
  view,
  players,
  onPick,
  onMove,
  onFormation,
}: {
  view: RoomView;
  players: Players;
  onPick: (id: string) => void;
  onMove: (from: number, to: number) => void;
  onFormation: (formation: FormationId) => void;
}) {
  const mover = useSlotMover(view, players, onMove);
  const me = view.participants.find((p) => p.id === view.meId)!;
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const { ctx, canPick, openCount } = usePickStatus(view, view.meId, players);

  const myTurn = view.phase === "picking" && view.pickerIds.includes(view.meId);
  const confirmed = view.myPick ? players.player(view.myPick) : undefined;
  // 公開で他の人に取られたなど、選べなくなった選手の選択は外す
  const selected = selectedId ? players.player(selectedId) : undefined;
  const selectable = selected && ctx.blocker(selected) === null ? selected : undefined;

  return (
    <>
      <FormationChanger view={view} players={players} current={me.formation!} onChange={onFormation} />
      <Pitch
        formation={me.formation!}
        acquisitions={view.acquisitions.filter((a) => a.participantId === view.meId)}
        players={players}
        mover={mover}
      />
      {mover && <p className="-mt-1 text-center text-xs text-ink-sub">{mover.hint}</p>}
      {view.settings.clubLimit !== null && !ctx.limitApplies && (
        <p className="rounded-lg bg-ink-2 p-3 text-xs text-ink-sub ring-1 ring-hairline ring-inset">
          空き枠に置ける選手の中に、チーム上限を満たす選手が残っていません。今回はチーム上限を無視して指名できます。
        </p>
      )}
      <PlayerList
        players={players}
        canPick={canPick}
        openCount={openCount}
        selectedId={selectable?.id ?? null}
        onSelect={setSelectedId}
      />

      {/* 画面下に固定する指名バー */}
      <div className="fixed inset-x-0 bottom-0 z-10 border-t border-hairline bg-ink/95 backdrop-blur">
        <div className="mx-auto flex max-w-md flex-col gap-2 px-4 py-3">
          {!myTurn ? (
            <p className="py-2 text-center text-sm text-ink-sub">
              {view.phase === "picking" ? "抽選に負けた人が指名し直しています…" : "公開を待っています…"}
            </p>
          ) : confirmed ? (
            <div className="flex items-center gap-2">
              <ClubBadge club={players.club(confirmed.clubId)} size={28} />
              <p className="min-w-0 flex-1 text-sm">
                <span className="font-bold">{confirmed.nameJa}</span> で確定しました
                <br />
                <span className="text-ink-sub">全員の確定を待っています…</span>
              </p>
            </div>
          ) : (
            <>
              <p className="truncate text-sm text-ink-sub">
                {selectable ? (
                  <>
                    <span className="font-bold text-white">{selectable.nameJa}</span>（{selectable.position}・
                    {players.club(selectable.clubId)?.nameJa}）
                  </>
                ) : (
                  "リストから選手を選んでください"
                )}
              </p>
              <Button disabled={!selectable} onClick={() => selectable && onPick(selectable.id)}>
                この選手で確定（変更できません）
              </Button>
            </>
          )}
        </div>
      </div>
    </>
  );
}

/**
 * 指名中にフォーメーションを変える。獲得済みの選手は新しい枠に置き直される。
 * 指名を確定したあと（公開まで）と、獲得済みの選手が収まらないフォーメーションには変えられない
 */
function FormationChanger({
  view,
  players,
  current,
  onChange,
}: {
  view: RoomView;
  players: Players;
  current: FormationId;
  onChange: (formation: FormationId) => void;
}) {
  const [open, setOpen] = useState(false);
  const locked = view.phase !== "picking" || view.myPick !== null;

  return (
    <section className="rounded-md bg-ink-2 px-3 py-2">
      <div className="flex items-center gap-2">
        <span className="text-sm text-ink-sub">フォーメーション</span>
        <span className="font-bold">{current}</span>
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          disabled={locked}
          className="ml-auto rounded-md bg-ink-3 px-3 py-1 text-sm text-white ring-1 ring-hairline ring-inset transition-colors duration-150 hover:bg-ink-line disabled:bg-transparent disabled:text-ink-mute"
        >
          {open && !locked ? "閉じる" : "変更"}
        </button>
      </div>
      {locked && view.myPick !== null && (
        <p className="mt-1 text-xs text-ink-sub">指名を確定したので、公開が終わるまで変更できません</p>
      )}
      {open && !locked && (
        <>
          <div className="mt-2 grid grid-cols-6 gap-1.5">
            {FORMATION_IDS.map((id) => {
              const fits = id === current || refitSlots(view, view.meId, id, players.catalog) !== null;
              return (
                <button
                  key={id}
                  type="button"
                  disabled={!fits}
                  aria-pressed={id === current}
                  onClick={() => {
                    if (id !== current) onChange(id);
                    setOpen(false);
                  }}
                  title={fits ? undefined : "獲得した選手が収まりません"}
                  className={`flex flex-col items-center gap-0.5 rounded-lg border-2 p-1 text-2xs font-bold disabled:opacity-35 ${id === current ? "border-volt" : "border-transparent bg-ink-3"}`}
                >
                  <MiniPitch formation={id} />
                  {id}
                </button>
              );
            })}
          </div>
          <p className="mt-1.5 text-xs text-ink-sub">
            獲得済みの選手は、新しいフォーメーションの枠に自動で置き直されます（経験ポジションの枠に移ることもあります）
          </p>
        </>
      )}
    </section>
  );
}

function TeamsPanel({ view, players }: { view: RoomView; players: Players }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {view.participants.map((p) => (
        <section key={p.id} className="flex flex-col gap-1">
          <h2 className="truncate text-sm font-bold">
            {p.name}
            <span className="ml-1 font-normal text-ink-sub">{p.formation}</span>
          </h2>
          {p.formation && (
            <Pitch
              formation={p.formation}
              acquisitions={view.acquisitions.filter((a) => a.participantId === p.id)}
              players={players}
              size="sm"
            />
          )}
        </section>
      ))}
    </div>
  );
}
