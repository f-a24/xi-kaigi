// ホストの操作（F15）：落ちたり放置したりしている参加者の代わりに指名する、またはルームから外す
import { useState } from "react";
import type { RoomView } from "../../game";
import type { Players } from "../hooks/usePlayers";
import { usePickStatus } from "../hooks/usePickStatus";
import { PlayerList } from "./PlayerList";
import { Button } from "./ui";

export type HostOperations = {
  /** playerId が null ならサーバーがランダムに選ぶ */
  proxyPick: (targetId: string, playerId: string | null) => void;
  kick: (targetId: string) => void;
};

/** いま外せるか（公開・抽選の演出中と結果表示のあとは外せない） */
export function canKick(view: RoomView, targetId: string): boolean {
  return targetId !== view.hostId && (view.phase === "formation" || view.phase === "picking");
}

/** 外す前に確認する（外された人の獲得選手は解放され、元に戻せないため） */
export function confirmKick(view: RoomView, targetId: string, kick: (id: string) => void): boolean {
  const name = view.participants.find((p) => p.id === targetId)?.name ?? "";
  if (!window.confirm(`${name}さんをルームから外しますか？\n獲得した選手は解放され、元に戻せません。`)) return false;
  kick(targetId);
  return true;
}

/** 参加者を選んだときに出る、ホスト用の操作メニュー */
export function HostActionSheet({
  view,
  players,
  targetId,
  host,
  onClose,
}: {
  view: RoomView;
  players: Players | null;
  targetId: string;
  host: HostOperations;
  onClose: () => void;
}) {
  const [choosing, setChoosing] = useState(false);
  const target = view.participants.find((p) => p.id === targetId);
  // 参加者が外れたなどで対象がいなくなったら閉じる
  if (!target) return null;

  const canProxy = view.phase === "picking" && view.pickerIds.includes(targetId) && !target.confirmed;
  const kickable = canKick(view, targetId);

  if (choosing && canProxy && players) {
    return (
      <ProxyPickSheet
        view={view}
        players={players}
        targetId={targetId}
        onPick={(playerId) => {
          host.proxyPick(targetId, playerId);
          onClose();
        }}
        onClose={onClose}
      />
    );
  }

  return (
    <div className="fixed inset-0 z-20 flex items-end justify-center bg-slate-900/40" onClick={onClose}>
      <div
        className="flex w-full max-w-md flex-col gap-2 rounded-t-2xl bg-white p-4 pb-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="font-bold">
          {target.name}さん
          <span className={`ml-2 text-xs font-normal ${target.connected ? "text-emerald-700" : "text-slate-500"}`}>
            {target.connected ? "接続中" : "未接続"}
          </span>
        </h2>
        <p className="text-xs text-slate-500">落ちたり放置したりしている参加者に、ホストだけが使える操作です。</p>
        {canProxy ? (
          <>
            <Button
              onClick={() => {
                host.proxyPick(targetId, null);
                onClose();
              }}
            >
              ランダムに代理指名
            </Button>
            <Button variant="secondary" onClick={() => setChoosing(true)} disabled={!players}>
              選手を選んで代理指名
            </Button>
          </>
        ) : (
          view.phase === "picking" && (
            <p className="text-sm text-slate-600">
              {target.confirmed ? "この人はもう指名を確定しています。" : "この人はいま指名の番ではありません。"}
            </p>
          )
        )}
        {kickable && (
          <button
            onClick={() => confirmKick(view, targetId, host.kick) && onClose()}
            className="rounded-lg px-4 py-3 font-bold text-rose-700 ring-1 ring-rose-300 hover:bg-rose-50"
          >
            ルームから外す
          </button>
        )}
        <button onClick={onClose} className="py-2 text-sm text-slate-500">
          閉じる
        </button>
      </div>
    </div>
  );
}

/** 代理指名の選手を選ぶ画面。対象の参加者から見た「指名できる選手」で絞り込む */
function ProxyPickSheet({
  view,
  players,
  targetId,
  onPick,
  onClose,
}: {
  view: RoomView;
  players: Players;
  targetId: string;
  onPick: (playerId: string) => void;
  onClose: () => void;
}) {
  const target = view.participants.find((p) => p.id === targetId)!;
  const { ctx, statusOf, openCount } = usePickStatus(view, targetId, players);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = selectedId ? players.player(selectedId) : undefined;
  const selectable = selected && ctx.blocker(selected) === null ? selected : undefined;

  return (
    <div className="fixed inset-0 z-20 overflow-y-auto bg-slate-50">
      <div className="mx-auto flex max-w-md flex-col gap-3 px-4 pt-4 pb-32">
        <header className="flex items-center justify-between">
          <h2 className="text-lg font-bold">{target.name}さんの代理指名</h2>
          <button onClick={onClose} className="text-sm text-slate-500">
            やめる
          </button>
        </header>
        <PlayerList
          players={players}
          statusOf={statusOf}
          openCount={openCount}
          selectedId={selectable?.id ?? null}
          onSelect={setSelectedId}
        />
      </div>
      <div className="fixed inset-x-0 bottom-0 border-t border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-md flex-col gap-2 px-4 py-3">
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
            {target.name}さんの指名として確定
          </Button>
        </div>
      </div>
    </div>
  );
}
