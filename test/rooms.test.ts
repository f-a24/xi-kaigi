import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import type { RoomSummary } from "../src/shared/room";
import { BASE, connect, createRoom, joinRoom, post } from "./room-helpers";

describe("ルームの作成と参加（HTTP）", () => {
  it("ルームを作り、参加画面向けの情報を返す", async () => {
    const host = await createRoom("たろう", 3);
    expect(host.roomId).toMatch(/^[a-z2-9]{10}$/);

    const res = await exports.default.fetch(`${BASE}/${host.roomId}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      roomId: host.roomId,
      phase: "lobby",
      settings: { clubLimit: 3 },
      hostName: "たろう",
      participantNames: ["たろう"],
      joinable: true,
    } satisfies RoomSummary);
  });

  it("参加すると参加者が増え、5人目は満員で断る", async () => {
    const host = await createRoom();
    for (const name of ["b", "c", "d"]) await joinRoom(host.roomId, name);
    const summary = (await (await exports.default.fetch(`${BASE}/${host.roomId}`)).json()) as RoomSummary;
    expect(summary.participantNames).toEqual(["ホスト", "b", "c", "d"]);
    expect(summary.joinable).toBe(false);

    const res = await post(`${BASE}/${host.roomId}/join`, { name: "e" });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "room_full" });
  });

  it("存在しないルーム・形の違うルーム ID は 404", async () => {
    expect((await exports.default.fetch(`${BASE}/abcdefghjk`)).status).toBe(404);
    expect((await exports.default.fetch(`${BASE}/INVALID`)).status).toBe(404);
    expect((await post(`${BASE}/abcdefghjk/join`, { name: "x" })).status).toBe(404);
  });

  it("名前やチーム上限が不正なら 400", async () => {
    expect((await post(BASE, { name: "", clubLimit: 2 })).status).toBe(400);
    expect((await post(BASE, { name: "a", clubLimit: 5 })).status).toBe(400);
    expect((await post(BASE, "oops")).status).toBe(400);
  });
});

describe("ルームの同期（WebSocket）", () => {
  it("hello で本人確認すると、自分から見た状態が届く", async () => {
    const host = await createRoom("たろう");
    const ws = await connect(host.roomId);
    ws.send({ type: "hello", token: host.token });
    const view = await ws.nextState();
    expect(view).toMatchObject({
      phase: "lobby",
      meId: host.participantId,
      hostId: host.participantId,
      participants: [{ id: host.participantId, name: "たろう", isHost: true, connected: true }],
    });
    ws.close();
  });

  it("token が違えば unauthorized で切断する", async () => {
    const host = await createRoom();
    const ws = await connect(host.roomId);
    ws.send({ type: "hello", token: "wrong" });
    expect(await ws.next()).toEqual({ type: "error", error: "unauthorized" });
  });

  it("参加・接続・切断が、ほかの参加者にリアルタイムに届く", async () => {
    const host = await createRoom("たろう");
    const hostWs = await connect(host.roomId);
    hostWs.send({ type: "hello", token: host.token });
    await hostWs.nextState();

    const guest = await joinRoom(host.roomId, "はなこ");
    // 参加した時点で、まだ接続していない参加者として届く
    let view = await hostWs.nextState((v) => v.participants.length === 2);
    expect(view.participants[1]).toMatchObject({ name: "はなこ", isHost: false, connected: false });

    const guestWs = await connect(host.roomId);
    guestWs.send({ type: "hello", token: guest.token });
    view = await hostWs.nextState((v) => v.participants[1]!.connected);
    expect(view.participants.map((p) => p.connected)).toEqual([true, true]);

    guestWs.close();
    view = await hostWs.nextState((v) => !v.participants[1]!.connected);
    expect(view.participants[1]!.connected).toBe(false);
    hostWs.close();
  });

  it("再接続すると、同じ参加者として最新の状態が届く（F12）", async () => {
    const host = await createRoom();
    const guest = await joinRoom(host.roomId, "はなこ");
    const first = await connect(host.roomId);
    first.send({ type: "hello", token: guest.token });
    await first.nextState();
    first.close();

    const again = await connect(host.roomId);
    again.send({ type: "hello", token: guest.token });
    const view = await again.nextState();
    expect(view.meId).toBe(guest.participantId);
    expect(view.participants).toHaveLength(2);
    again.close();
  });

  it("ホストが開始するとフォーメーション選択に進み、ホスト以外は開始できない", async () => {
    const host = await createRoom();
    const guest = await joinRoom(host.roomId, "はなこ");
    const hostWs = await connect(host.roomId);
    const guestWs = await connect(host.roomId);
    hostWs.send({ type: "hello", token: host.token });
    guestWs.send({ type: "hello", token: guest.token });
    await guestWs.nextState((v) => v.participants.every((p) => p.connected));

    guestWs.send({ type: "start" });
    expect(await guestWs.next()).toEqual({ type: "error", error: "not_host" });

    hostWs.send({ type: "start" });
    expect((await guestWs.nextState((v) => v.phase !== "lobby")).phase).toBe("formation");

    // 開始後は参加できない
    const res = await post(`${BASE}/${host.roomId}/join`, { name: "おそい" });
    expect(await res.json()).toEqual({ error: "not_in_lobby" });
    hostWs.close();
    guestWs.close();
  });

  it("本人確認の前の操作と、不正なメッセージは受け付けない", async () => {
    const host = await createRoom();
    const ws = await connect(host.roomId);
    ws.send({ type: "start" });
    expect(await ws.next()).toEqual({ type: "error", error: "unauthorized" });
    ws.send({ type: "unknown" });
    expect(await ws.next()).toEqual({ type: "error", error: "invalid_request" });
    ws.close();
  });
});
