import { useState } from "react";
import { MAX_PARTICIPANTS, MIN_PARTICIPANTS, type RoomView } from "../../game";
import { Button, clubLimitLabel, Credits, Page } from "./ui";

// S3：ロビー（F3）。参加者の一覧をリアルタイムに表示し、ホストだけが開始できる
export function Lobby({ view, onStart }: { view: RoomView; onStart: () => void }) {
  const isHost = view.meId === view.hostId;
  const canStart = view.participants.length >= MIN_PARTICIPANTS;

  return (
    <Page>
      <header>
        <p className="text-sm text-slate-500">イレブン会議</p>
        <h1 className="text-2xl font-bold">ロビー</h1>
      </header>

      <ShareUrl />

      <section className="rounded-xl bg-white p-4 shadow-sm">
        <h2 className="mb-2 flex items-baseline justify-between font-bold">
          参加者
          <span className="text-sm font-normal text-slate-500">
            {view.participants.length} / {MAX_PARTICIPANTS}人
          </span>
        </h2>
        <ul className="flex flex-col gap-2">
          {view.participants.map((p) => (
            <li key={p.id} className="flex items-center gap-2">
              <span
                className={`size-2.5 shrink-0 rounded-full ${p.connected ? "bg-emerald-500" : "bg-slate-300"}`}
                title={p.connected ? "接続中" : "未接続"}
              />
              <span className="truncate">{p.name}</span>
              {p.id === view.meId && <span className="text-xs text-slate-500">（あなた）</span>}
              {p.isHost && <span className="rounded bg-amber-100 px-1.5 text-xs text-amber-800">ホスト</span>}
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-xl bg-white p-4 text-sm shadow-sm">
        <h2 className="mb-2 font-bold">ルール</h2>
        <ul className="list-disc space-y-1 pl-5 text-slate-700">
          <li>全11ラウンド。毎ラウンド、全員が同時に伏せて1人ずつ指名します</li>
          <li>同じ選手を指名したら抽選。負けた人はそのラウンドで指名し直します</li>
          <li>
            チーム上限：<strong>{clubLimitLabel(view.settings.clubLimit)}</strong>
          </li>
        </ul>
      </section>

      {isHost ? (
        <div className="flex flex-col gap-2">
          <Button onClick={onStart} disabled={!canStart}>
            ドラフトを開始
          </Button>
          {!canStart && <p className="text-center text-sm text-slate-500">あと1人以上の参加を待っています</p>}
        </div>
      ) : (
        <p className="text-center text-slate-600">ホストが開始するのを待っています…</p>
      )}

      <Credits />
    </Page>
  );
}

function ShareUrl() {
  const url = location.href;
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // クリップボードが使えない環境では、表示された URL を手でコピーしてもらう
    }
  };
  return (
    <section className="flex flex-col gap-2 rounded-xl bg-white p-4 shadow-sm">
      <h2 className="text-sm font-bold">この URL を友達に送って参加してもらおう</h2>
      <div className="flex gap-2">
        <input readOnly value={url} className="min-w-0 flex-1 rounded-lg bg-slate-100 px-3 text-sm" onFocus={(e) => e.target.select()} />
        <button onClick={copy} className="shrink-0 rounded-lg border border-slate-300 px-3 py-2 text-sm font-bold">
          {copied ? "コピーしました" : "コピー"}
        </button>
      </div>
    </section>
  );
}
