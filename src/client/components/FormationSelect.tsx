// S4：フォーメーション選択（F4）。全員が選び終えたらサーバーがラウンド1に進める
import { useState } from "react";
import { FORMATION_IDS, FORMATIONS, type FormationId, type RoomView } from "../../game";
import { canKick, KickConfirmDialog } from "./HostActions";
import { pitchRows } from "./Pitch";
import { Button, Masthead, Page } from "./ui";

export function FormationSelect({
  view,
  onChoose,
  onKick,
}: {
  view: RoomView;
  onChoose: (f: FormationId) => void;
  onKick: (targetId: string) => void;
}) {
  const isHost = view.meId === view.hostId;
  const me = view.participants.find((p) => p.id === view.meId);
  const chosen = me?.formation ?? null;
  const [selected, setSelected] = useState<FormationId>(chosen ?? "4-4-2");
  const waiting = view.participants.filter((p) => p.formation === null);
  const [kickTarget, setKickTarget] = useState<string | null>(null);

  return (
    <Page>
      <Masthead title="フォーメーションを選ぶ">
        選んだフォーメーションの枠に合うポジションの選手を指名していきます。全員が決めたらドラフト開始です。
      </Masthead>

      <div className="grid grid-cols-3 gap-2">
        {FORMATION_IDS.map((id) => (
          <button
            key={id}
            onClick={() => setSelected(id)}
            aria-pressed={selected === id}
            className={`flex flex-col items-center gap-1 rounded-md border-2 bg-ink-2 p-2 ${selected === id ? "border-volt" : "border-transparent"}`}
          >
            <MiniPitch formation={id} />
            <span className="font-bold">{id}</span>
            <span className="text-[10px] text-ink-sub">
              DF{FORMATIONS[id].DF}・MF{FORMATIONS[id].MF}・FW{FORMATIONS[id].FW}
            </span>
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-2">
        <Button onClick={() => onChoose(selected)} disabled={chosen === selected}>
          {chosen === null ? `${selected} で決定` : chosen === selected ? `${chosen} で決定済み` : `${selected} に変更`}
        </Button>
        {chosen !== null && (
          <p className="text-center text-sm text-ink-sub">
            {waiting.length > 0
              ? `${waiting.map((p) => p.name).join("、")} さんを待っています（全員が決めるまでは変更できます）`
              : "まもなく始まります…"}
          </p>
        )}
      </div>

      <section className="rounded-md bg-ink-2 p-4">
        <h2 className="mb-2 font-bold">選択状況</h2>
        <ul className="flex flex-col gap-1.5">
          {view.participants.map((p) => (
            <li key={p.id} className="flex items-center gap-2 text-sm">
              <span className={`size-2.5 shrink-0 rounded-full ${p.connected ? "bg-ok" : "bg-ink-line"}`} />
              <span className="truncate">{p.name}</span>
              {p.id === view.meId && <span className="text-xs text-ink-sub">（あなた）</span>}
              <span className={`ml-auto text-xs ${p.formation ? "font-bold text-white" : "text-ink-mute"}`}>
                {p.formation ? "決定済み" : "選択中…"}
              </span>
              {isHost && canKick(view, p.id) && (
                <button
                  onClick={() => setKickTarget(p.id)}
                  className="shrink-0 rounded px-2 py-0.5 text-xs text-rose-300 ring-1 ring-rose-300"
                >
                  外す
                </button>
              )}
            </li>
          ))}
        </ul>
      </section>
      {kickTarget && (
        <KickConfirmDialog view={view} targetId={kickTarget} onKick={onKick} onClose={() => setKickTarget(null)} />
      )}
    </Page>
  );
}

/** フォーメーションの形を点で示す小さなピッチ */
export function MiniPitch({ formation }: { formation: FormationId }) {
  return (
    <div className="flex aspect-[3/4] w-full flex-col justify-around rounded-sm bg-turf py-1">
      {pitchRows(formation).map((row, i) => (
        <div key={i} className="flex justify-around px-1">
          {row.map((slot) => (
            <span key={slot} className="size-2 rounded-full bg-white" />
          ))}
        </div>
      ))}
    </div>
  );
}
