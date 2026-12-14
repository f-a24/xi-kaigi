import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router";
import type { RoomView } from "../../game";
import { ROOM_ID_PATTERN, type MembershipResponse, type RoomError as RoomErrorCode } from "../../shared/room";
import { JoinView, RoomError } from "../components/JoinView";
import { Draft } from "../components/Draft";
import { FormationSelect } from "../components/FormationSelect";
import type { HostOperations } from "../components/HostActions";
import { Lobby } from "../components/Lobby";
import { Results } from "../components/Results";
import { RevealOverlay } from "../components/RevealOverlay";
import { ErrorText, Page } from "../components/ui";
import { usePlayers } from "../hooks/usePlayers";
import { useRoom } from "../hooks/useRoom";
import { clearMembership, loadMembership } from "../lib/storage";

// S2〜S7：ルーム画面。サーバーから届くフェーズに応じて表示を切り替える
export function RoomPage() {
  const roomId = useParams().roomId ?? "";
  const [membership, setMembership] = useState(() => loadMembership(roomId));
  const [ended, setEnded] = useState<string | null>(null);

  if (!ROOM_ID_PATTERN.test(roomId)) return <RoomError error="room_not_found" />;
  // キックされた・ルームが削除された
  if (ended) return <RoomError error={ended} />;
  // まだ参加していない端末では、参加画面を出す
  if (!membership) return <JoinView roomId={roomId} onJoined={setMembership} />;
  return (
    <ConnectedRoom
      key={membership.token}
      membership={membership}
      onEnded={(reason) => {
        clearMembership(roomId);
        setMembership(null);
        // token が通らないだけなら参加画面に戻す（参加できる状態ならそのまま参加し直せる）
        if (reason !== "unauthorized") setEnded(reason);
      }}
    />
  );
}

function ConnectedRoom({
  membership,
  onEnded,
}: {
  membership: MembershipResponse;
  onEnded: (reason: RoomErrorCode) => void;
}) {
  const { view, status, error, endedBy, send } = useRoom(membership.roomId, membership.token);
  // 選手一覧はドラフト開始時にルームへ保存されるので、開始後に読み込む（フォーメーション選択中に先読みしておく）
  const players = usePlayers(membership.roomId, view !== null && view.phase !== "lobby");
  const move = (from: number, to: number) => send({ type: "move", from, to });
  const host: HostOperations = {
    proxyPick: (targetId, playerId) => send({ type: "proxyPick", targetId, playerId }),
    kick: (targetId) => send({ type: "kick", targetId }),
  };

  // タブのタイトルに状況を出す（別のタブを見ていても、自分の番に気づけるように）
  useEffect(() => {
    document.title = view ? `${roomTitle(view)} | イレブン会議` : "イレブン会議";
    return () => {
      document.title = "イレブン会議";
    };
  }, [view]);

  // このルームに戻れなくなったら、保存した情報を消す
  useEffect(() => {
    if (status === "ended" && endedBy) onEnded(endedBy);
  }, [status, endedBy, onEnded]);

  if (!view) return <Page>{status === "reconnecting" ? "接続を再試行しています…" : "接続中…"}</Page>;

  return (
    <>
      {status === "reconnecting" && (
        <div className="sticky top-0 z-10 border-b border-hairline bg-ink-2 py-2 text-center text-sm text-ink-sub">
          接続が切れました。再接続しています…
        </div>
      )}
      <ToastError error={error} />
      {view.phase === "lobby" ? (
        <Lobby view={view} onStart={() => send({ type: "start" })} />
      ) : view.phase === "formation" ? (
        <FormationSelect view={view} onChoose={(formation) => send({ type: "formation", formation })} onKick={host.kick} />
      ) : view.phase === "finished" ? (
        <Results view={view} players={players} onMove={move} />
      ) : (
        <>
          <Draft view={hideLotteryResults(view)} players={players} onPick={(playerId) => send({ type: "pick", playerId })}
            onMove={move}
            onFormation={(formation) => send({ type: "formation", formation })}
            host={host}
          />
          <RevealOverlay view={view} players={players} />
        </>
      )}
    </>
  );
}

function roomTitle(view: RoomView): string {
  switch (view.phase) {
    case "lobby":
      return `ロビー（${view.participants.length}人）`;
    case "formation":
      return "フォーメーション選択";
    case "picking":
      return view.pickerIds.includes(view.meId) && !view.myPick
        ? `★あなたの指名 ラウンド${view.round}`
        : `ラウンド${view.round}`;
    case "revealing":
    case "lottery":
      return `ラウンド${view.round} 公開`;
    case "finished":
      return "ドラフト結果";
  }
}

/**
 * 公開・抽選の演出中は、抽選になった選手の獲得をオーバーレイの後ろの画面に出さない
 * （ルーレットが止まる前に結果が見えてしまうため）
 */
function hideLotteryResults(view: RoomView): RoomView {
  if ((view.phase !== "revealing" && view.phase !== "lottery") || !view.reveal?.lotteries.length) return view;
  const contested = new Set(view.reveal.lotteries.map((l) => l.playerId));
  return { ...view, acquisitions: view.acquisitions.filter((a) => !contested.has(a.playerId)) };
}

/**
 * 操作のエラーを数秒だけ表示する。
 * popover="manual" で最前面（top layer）に出すので、モーダルの演出やシートが開いていても隠れない
 */
function ToastError({ error }: { error: { error: string; at: number } | null }) {
  const [visible, setVisible] = useState<typeof error>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!error) return;
    setVisible(error);
    const timer = setTimeout(() => setVisible(null), 4000);
    return () => clearTimeout(timer);
  }, [error]);
  useEffect(() => {
    const toast = ref.current;
    if (!toast) return;
    if (!visible) toast.hidePopover();
    // モーダルを開いたあとに出し直すと、そのモーダルより前に出る
    else if (!toast.matches(":popover-open")) toast.showPopover();
    else {
      toast.hidePopover();
      toast.showPopover();
    }
  }, [visible]);
  return (
    <div
      ref={ref}
      popover="manual"
      className="inset-x-4 top-auto bottom-4 mx-auto mb-0 w-auto max-w-md rounded-lg border border-rose-400/30 bg-ink-2 p-3"
    >
      {visible && <ErrorText error={visible.error} />}
    </div>
  );
}
