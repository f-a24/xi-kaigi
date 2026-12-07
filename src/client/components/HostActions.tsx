// ホストの操作（F15）：落ちたり放置したりしている参加者の代わりに指名する、またはルームから外す
import { useId, useState } from "react";
import type { RoomView } from "../../game";
import type { Players } from "../hooks/usePlayers";
import { usePickStatus } from "../hooks/usePickStatus";
import { PlayerList } from "./PlayerList";
import { Button, ConfirmDialog, Dialog, SHEET_CLASS } from "./ui";

export type HostOperations = {
  /** playerId が null ならサーバーがランダムに選ぶ */
  proxyPick: (targetId: string, playerId: string | null) => void;
  kick: (targetId: string) => void;
};

/** いま外せるか（公開・抽選の演出中と結果表示のあとは外せない） */
export function canKick(view: RoomView, targetId: string): boolean {
  return targetId !== view.hostId && (view.phase === "formation" || view.phase === "picking");
}

/** 外す前の確認（外された人の獲得選手は解放され、元に戻せないため） */
export function KickConfirmDialog({
  view,
  targetId,
  onKick,
  onClose,
}: {
  view: RoomView;
  targetId: string;
  onKick: (id: string) => void;
  onClose: () => void;
}) {
  const name = view.participants.find((p) => p.id === targetId)?.name ?? "";
  return (
    <ConfirmDialog
      title={`${name}さんをルームから外しますか？`}
      confirmLabel="ルームから外す"
      onConfirm={() => onKick(targetId)}
      onClose={onClose}
    >
      獲得した選手は解放され、元に戻せません。
    </ConfirmDialog>
  );
}

/** 参加者を選んだときに出る、ホスト用の操作シート */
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
  const [confirmingKick, setConfirmingKick] = useState(false);
  const titleId = useId();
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
          // 確定が届くとこの画面は描き替わり、close イベントを受け取れないことがあるので、ここで閉じる
          onClose();
        }}
        onClose={onClose}
      />
    );
  }

  return (
    <Dialog onClose={onClose} labelledBy={titleId} className={SHEET_CLASS}>
      {/* method="dialog" の中の送信ボタンは、押すとシートを閉じる */}
      <form method="dialog" className="flex flex-col gap-2">
        <h2 id={titleId} className="font-bold">
          {target.name}さん
          <span className={`ml-2 text-xs font-normal ${target.connected ? "text-emerald-700" : "text-slate-500"}`}>
            {target.connected ? "接続中" : "未接続"}
          </span>
        </h2>
        <p className="text-xs text-slate-500">落ちたり放置したりしている参加者に、ホストだけが使える操作です。</p>
        {canProxy ? (
          <>
            <Button onClick={() => host.proxyPick(targetId, null)}>ランダムに代理指名</Button>
            <Button type="button" variant="secondary" onClick={() => setChoosing(true)} disabled={!players}>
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
            type="button"
            onClick={() => setConfirmingKick(true)}
            className="rounded-lg px-4 py-3 font-bold text-rose-700 ring-1 ring-rose-300 hover:bg-rose-50"
          >
            ルームから外す
          </button>
        )}
        <button className="py-2 text-sm text-slate-500">閉じる</button>
      </form>
      {confirmingKick && (
        <KickConfirmDialog
          view={view}
          targetId={targetId}
          onKick={(id) => {
            host.kick(id);
            onClose();
          }}
          onClose={() => setConfirmingKick(false)}
        />
      )}
    </Dialog>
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
  const titleId = useId();
  const selected = selectedId ? players.player(selectedId) : undefined;
  const selectable = selected && ctx.blocker(selected) === null ? selected : undefined;

  return (
    <Dialog
      onClose={onClose}
      closedBy="closerequest"
      labelledBy={titleId}
      className="m-0 h-dvh max-h-none w-full max-w-none bg-slate-50 p-0 text-slate-900"
    >
      <div className="mx-auto flex min-h-full max-w-md flex-col gap-3 px-4 pt-4">
        <header className="flex items-center justify-between">
          <h2 id={titleId} className="text-lg font-bold">
            {target.name}さんの代理指名
          </h2>
          <form method="dialog">
            <button className="text-sm text-slate-500">やめる</button>
          </form>
        </header>
        <PlayerList
          players={players}
          statusOf={statusOf}
          openCount={openCount}
          selectedId={selectable?.id ?? null}
          onSelect={setSelectedId}
        />
        {/* 画面下に固定する確定バー。確定すると画面を閉じる */}
        <form
          method="dialog"
          className="sticky bottom-0 -mx-4 mt-auto flex flex-col gap-2 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur"
        >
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
        </form>
      </div>
    </Dialog>
  );
}
