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
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-3 px-4 pt-4 pb-32">
      <header className="flex items-baseline justify-between">
        <h1 className="text-xl font-bold">
          ラウンド {view.round}
          <span className="text-sm font-normal text-slate-500"> / {ROUNDS}</span>
        </h1>
        {isRepick && <span className="rounded bg-amber-100 px-2 py-0.5 text-sm font-bold text-amber-800">再指名</span>}
      </header>

      <ParticipantStatus view={view} players={players} host={host} />

      <div className="grid grid-cols-2 rounded-lg bg-slate-200 p-1 text-sm font-bold">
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
            className="rounded-md py-1.5 text-slate-600 aria-pressed:bg-white aria-pressed:text-slate-900 aria-pressed:shadow-sm"
          >
            {label}
          </button>
        ))}
      </div>

      {!players ? (
        <p className="py-8 text-center text-slate-500">選手データを読み込んでいます…</p>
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
    <ul className="grid grid-cols-2 gap-1.5">
      {view.participants.map((p) => {
        const picking = view.phase === "picking" && view.pickerIds.includes(p.id);
        return (
          <li key={p.id} className="flex items-center gap-1.5 rounded-lg bg-white px-2 py-1.5 text-sm shadow-sm">
            <span
              className={`size-2 shrink-0 rounded-full ${p.connected ? "bg-emerald-500" : "bg-slate-300"}`}
              title={p.connected ? "接続中" : "未接続"}
            />
            <span className="min-w-0 flex-1 truncate">
              {p.name}
              {p.id === view.meId && <span className="text-xs text-slate-500">（自分）</span>}
            </span>
            <span
              className={`shrink-0 text-xs font-bold ${!picking ? "text-slate-400" : p.confirmed ? "text-emerald-700" : "text-amber-700"}`}
            >
              {!picking ? "待機" : p.confirmed ? "確定" : "考え中"}
            </span>
            {isHost && p.id !== view.meId && (
              <button
                onClick={() => setTarget(p.id)}
                aria-label={`${p.name}さんへの操作`}
                className="-my-1 -mr-1 shrink-0 rounded px-1.5 text-lg leading-none text-slate-500 hover:bg-slate-100"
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
      {mover && <p className="-mt-1 text-center text-xs text-slate-500">{mover.hint}</p>}
      {view.settings.clubLimit !== null && !ctx.limitApplies && (
        <p className="rounded-lg bg-sky-50 p-2 text-xs text-sky-900">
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
      <div className="fixed inset-x-0 bottom-0 z-10 border-t border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-md flex-col gap-2 px-4 py-3">
          {!myTurn ? (
            <p className="py-2 text-center text-sm text-slate-600">
              {view.phase === "picking" ? "抽選に負けた人が指名し直しています…" : "公開を待っています…"}
            </p>
          ) : confirmed ? (
            <div className="flex items-center gap-2">
              <ClubBadge club={players.club(confirmed.clubId)} size={28} />
              <p className="min-w-0 flex-1 text-sm">
                <span className="font-bold">{confirmed.nameJa}</span> で確定しました
                <br />
                <span className="text-slate-500">全員の確定を待っています…</span>
              </p>
            </div>
          ) : (
            <>
              <p className="truncate text-sm text-slate-600">
                {selectable ? (
                  <>
                    <span className="font-bold text-slate-900">{selectable.nameJa}</span>（{selectable.position}・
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
    <section className="rounded-xl bg-white px-3 py-2 shadow-sm">
      <div className="flex items-center gap-2">
        <span className="text-sm text-slate-600">フォーメーション</span>
        <span className="font-bold">{current}</span>
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          disabled={locked}
          className="ml-auto rounded-md px-2 py-1 text-sm text-emerald-700 ring-1 ring-emerald-600 disabled:text-slate-400 disabled:ring-slate-300"
        >
          {open && !locked ? "閉じる" : "変更"}
        </button>
      </div>
      {locked && view.myPick !== null && (
        <p className="mt-1 text-xs text-slate-500">指名を確定したので、公開が終わるまで変更できません</p>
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
                  className={`flex flex-col items-center gap-0.5 rounded-lg border-2 p-1 text-[11px] font-bold disabled:opacity-35 ${id === current ? "border-emerald-600" : "border-transparent bg-slate-50"}`}
                >
                  <MiniPitch formation={id} />
                  {id}
                </button>
              );
            })}
          </div>
          <p className="mt-1.5 text-xs text-slate-500">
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
            <span className="ml-1 font-normal text-slate-500">{p.formation}</span>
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
