// ルームの WebSocket 接続（F12：切れたら自動で再接続し、最新の状態を受け取り直す）
import { useCallback, useEffect, useRef, useState } from "react";
import type { RoomView } from "../../game";
import { api } from "../lib/api";
import { PING, type ClientMessage, type RoomError, type ServerMessage } from "../../shared/room";

/**
 * 接続の状態。ended はもうこのルームに戻れない状態（理由は endedBy）：
 * token が通らない・キックされた・ルームが削除された
 */
export type ConnectionStatus = "connecting" | "open" | "reconnecting" | "ended";

/** これが届いたら、つなぎ直しても意味がないので止める */
const FATAL_ERRORS: readonly RoomError[] = ["unauthorized", "kicked", "room_not_found"];

const PING_INTERVAL_MS = 30_000;
const MAX_RETRY_DELAY_MS = 10_000;

export function useRoom(roomId: string, token: string) {
  const [view, setView] = useState<RoomView | null>(null);
  const [status, setStatus] = useState<ConnectionStatus>("connecting");
  const [error, setError] = useState<{ error: RoomError; at: number } | null>(null);
  const [endedBy, setEndedBy] = useState<RoomError | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    let stopped = false;
    let retry = 0;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;

    const end = (reason: RoomError) => {
      stopped = true;
      clearTimeout(retryTimer);
      setEndedBy(reason);
      setStatus("ended");
    };

    const connect = () => {
      clearTimeout(retryTimer);
      const protocol = location.protocol === "https:" ? "wss:" : "ws:";
      const ws = new WebSocket(`${protocol}//${location.host}/api/rooms/${roomId}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        retry = 0;
        ws.send(JSON.stringify({ type: "hello", token } satisfies ClientMessage));
      };
      ws.onmessage = (event) => {
        if (event.data === "pong") return;
        const message = JSON.parse(event.data as string) as ServerMessage;
        if (message.type === "state") {
          setView(message.view);
          setStatus("open");
        } else if (FATAL_ERRORS.includes(message.error)) {
          end(message.error);
        } else {
          setError({ error: message.error, at: Date.now() });
        }
      };
      ws.onclose = () => {
        if (wsRef.current === ws) wsRef.current = null;
        if (stopped) return;
        setStatus("reconnecting");
        // 何度か続けて失敗したら、ルームが削除されていないか確かめる（WebSocket では 404 を受け取れないため）
        if (retry >= 2) {
          void api.getRoom(roomId).then((result) => {
            if (!stopped && !result.ok && result.error === "room_not_found") end("room_not_found");
          });
        }
        retryTimer = setTimeout(connect, Math.min(1000 * 2 ** retry++, MAX_RETRY_DELAY_MS));
      };
    };

    // スリープやタブの切り替えから戻ったら、待たずにつなぎ直す
    const reconnectNow = () => {
      if (stopped || document.visibilityState !== "visible") return;
      const ws = wsRef.current;
      if (!ws || ws.readyState === WebSocket.CLOSED || ws.readyState === WebSocket.CLOSING) connect();
    };

    // 接続が黙って切れないように、定期的に ping を送る（サーバーは休止したまま応答する）
    const ping = setInterval(() => {
      if (wsRef.current?.readyState === WebSocket.OPEN) wsRef.current.send(PING);
    }, PING_INTERVAL_MS);

    connect();
    document.addEventListener("visibilitychange", reconnectNow);
    window.addEventListener("online", reconnectNow);
    return () => {
      stopped = true;
      clearTimeout(retryTimer);
      clearInterval(ping);
      document.removeEventListener("visibilitychange", reconnectNow);
      window.removeEventListener("online", reconnectNow);
      wsRef.current?.close(1000);
      wsRef.current = null;
    };
  }, [roomId, token]);

  const send = useCallback((message: ClientMessage) => {
    const ws = wsRef.current;
    if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message));
  }, []);

  return { view, status, error, endedBy, send };
}
