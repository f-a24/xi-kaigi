// ルームの API・WebSocket のテストで使う道具
import { exports } from "cloudflare:workers";
import { expect } from "vitest";
import type { RoomView } from "../src/game";
import type { MembershipResponse, ServerMessage } from "../src/shared/room";

export const BASE = "http://example.com/api/rooms";

export function post(url: string, body: unknown) {
  return exports.default.fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export async function createRoom(name = "ホスト", clubLimit: number | null = 2): Promise<MembershipResponse> {
  const res = await post(BASE, { name, clubLimit });
  expect(res.status).toBe(201);
  return res.json();
}

export async function joinRoom(roomId: string, name: string): Promise<MembershipResponse> {
  const res = await post(`${BASE}/${roomId}/join`, { name });
  expect(res.status).toBe(201);
  return res.json();
}

/** WebSocket の接続。届いたメッセージを順に取り出せる */
export async function connect(roomId: string) {
  const res = await exports.default.fetch(`${BASE}/${roomId}/ws`, { headers: { Upgrade: "websocket" } });
  expect(res.status).toBe(101);
  const ws = res.webSocket!;
  const queue: ServerMessage[] = [];
  const waiters: ((m: ServerMessage) => void)[] = [];
  let closed: number | null = null;
  ws.addEventListener("message", (e) => {
    const message = JSON.parse(e.data as string) as ServerMessage;
    const waiter = waiters.shift();
    if (waiter) waiter(message);
    else queue.push(message);
  });
  ws.addEventListener("close", (e) => {
    closed = e.code;
  });
  ws.accept();
  return {
    send: (message: unknown) => ws.send(JSON.stringify(message)),
    close: () => ws.close(1000),
    get closedCode() {
      return closed;
    },
    next(): Promise<ServerMessage> {
      const queued = queue.shift();
      if (queued) return Promise.resolve(queued);
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("メッセージが届きませんでした")), 2000);
        waiters.push((m) => {
          clearTimeout(timer);
          resolve(m);
        });
      });
    },
    /** エラーが届くまで待つ（途中の状態は読み捨てる） */
    async nextError(): Promise<ServerMessage> {
      for (;;) {
        const message = await this.next();
        if (message.type === "error") return message;
      }
    },
    /** 条件に合う状態が届くまで待つ */
    async nextState(predicate: (view: RoomView) => boolean = () => true): Promise<RoomView> {
      for (;;) {
        const message = await this.next();
        if (message.type === "state" && predicate(message.view)) return message.view;
      }
    },
  };
}

