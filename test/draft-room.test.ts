import { runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import type { RoomView } from "../src/game";
import type { PlayersResponse } from "../src/shared/api";
import { BASE, connect, createRoom, joinRoom } from "./room-helpers";

const NOW = "2026-12-06T00:00:00.000Z";

// 2クラブ・GK3人／FW3人だけの小さな選手マスタ
beforeEach(async () => {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM players"),
    env.DB.prepare("DELETE FROM clubs"),
    env.DB.prepare(
      `INSERT INTO clubs (id, league, name, short_name, tla, name_ja, wikipedia_title, logo, color) VALUES
       ('arsenal', 'PL', 'Arsenal', 'Arsenal', 'ARS', 'アーセナル', 'Arsenal F.C.', NULL, '#EF0107'),
       ('liverpool', 'PL', 'Liverpool', 'Liverpool', 'LIV', 'リヴァプール', 'Liverpool F.C.', NULL, '#C8102E')`,
    ),
    env.DB.prepare(
      `INSERT INTO players (id, league, club_id, name, name_ja, position, shirt_number, nationality, active, updated_at) VALUES
       ('G1', 'PL', 'arsenal', 'Keeper One', 'キーパー1', 'GK', 1, 'ENG', 1, ?1),
       ('G2', 'PL', 'liverpool', 'Keeper Two', 'キーパー2', 'GK', 1, 'ENG', 1, ?1),
       ('G3', 'PL', 'liverpool', 'Keeper Three', 'キーパー3', 'GK', 13, 'ENG', 1, ?1),
       ('F1', 'PL', 'arsenal', 'Forward One', 'フォワード1', 'FW', 9, 'ENG', 1, ?1),
       ('F2', 'PL', 'liverpool', 'Forward Two', 'フォワード2', 'FW', 11, 'ENG', 1, ?1)`,
    ).bind(NOW),
  ]);
});

function stub(roomId: string) {
  return env.ROOM.get(env.ROOM.idFromName(roomId));
}

function alarm(roomId: string) {
  return runDurableObjectAlarm(stub(roomId));
}

/** 2人でルームに入り、開始してフォーメーションを選び、ラウンド1の指名まで進める */
async function startDraft() {
  const host = await createRoom("たろう", 2);
  const guest = await joinRoom(host.roomId, "はなこ");
  const hostWs = await connect(host.roomId);
  const guestWs = await connect(host.roomId);
  hostWs.send({ type: "hello", token: host.token });
  guestWs.send({ type: "hello", token: guest.token });
  await guestWs.nextState((v) => v.participants.every((p) => p.connected));

  hostWs.send({ type: "start" });
  await guestWs.nextState((v) => v.phase === "formation");
  hostWs.send({ type: "formation", formation: "4-4-2" });
  guestWs.send({ type: "formation", formation: "4-3-3" });
  const view = await guestWs.nextState((v) => v.phase === "picking");
  await hostWs.nextState((v) => v.phase === "picking");
  return { host, guest, hostWs, guestWs, view };
}

describe("ドラフトの進行（Durable Object）", () => {
  it("全員がフォーメーションを選ぶとラウンド1の指名に進む（F4）", async () => {
    const { host, guest, view, hostWs, guestWs } = await startDraft();
    expect(view.round).toBe(1);
    expect(view.pickerIds).toEqual([host.participantId, guest.participantId]);
    expect(view.participants.map((p) => p.formation)).toEqual(["4-4-2", "4-3-3"]);
    hostWs.close();
    guestWs.close();
  });

  it("伏せた指名は、確定したことだけがほかの参加者に届く（F6）", async () => {
    const { hostWs, guestWs } = await startDraft();
    hostWs.send({ type: "pick", playerId: "F1" });
    const mine = await hostWs.nextState((v) => v.myPick !== null);
    expect(mine.myPick).toBe("F1");

    const message = await guestWs.next();
    expect(message.type).toBe("state");
    const theirs = (message as { view: RoomView }).view;
    expect(theirs.participants[0]!.confirmed).toBe(true);
    expect(theirs.myPick).toBeNull();
    // 相手の指名した選手 ID は、どこにも含まれない
    expect(JSON.stringify(message)).not.toContain("F1");

    // 確定後は変更できない
    hostWs.send({ type: "pick", playerId: "F2" });
    expect(await hostWs.next()).toEqual({ type: "error", error: "already_confirmed" });
    hostWs.close();
    guestWs.close();
  });

  it("競合したら抽選し、負けた人だけが同じラウンドで指名し直す（F7〜F9）", async () => {
    const { host, guest, hostWs, guestWs } = await startDraft();
    hostWs.send({ type: "pick", playerId: "F1" });
    guestWs.send({ type: "pick", playerId: "F1" });

    // 一斉公開：抽選の結果も公開の時点で決まっている
    const revealed = await hostWs.nextState((v) => v.phase === "revealing");
    expect(revealed.reveal!.picks).toEqual([
      { participantId: host.participantId, playerId: "F1" },
      { participantId: guest.participantId, playerId: "F1" },
    ]);
    const [lottery] = revealed.reveal!.lotteries;
    expect(lottery!.candidateIds).toEqual([host.participantId, guest.participantId]);
    const winnerId = lottery!.winnerId;
    const loserId = winnerId === host.participantId ? guest.participantId : host.participantId;
    // FW の最初の枠に入る（4-4-2 なら 9、4-3-3 なら 8）
    const slot = winnerId === host.participantId ? 9 : 8;
    expect(revealed.acquisitions).toEqual([{ participantId: winnerId, slot, playerId: "F1", round: 1 }]);

    // 演出の時間が経つと、抽選 → 再指名へ進む
    expect(await alarm(host.roomId)).toBe(true);
    expect((await hostWs.nextState()).phase).toBe("lottery");
    expect(await alarm(host.roomId)).toBe(true);
    const repick = await hostWs.nextState();
    expect(repick).toMatchObject({ phase: "picking", round: 1, pickerIds: [loserId], reveal: null });

    // 勝った人は指名できない。負けた人が指名し直すと、競合がないので次のラウンドへ
    const [winnerWs, loserWs] = winnerId === host.participantId ? [hostWs, guestWs] : [guestWs, hostWs];
    winnerWs.send({ type: "pick", playerId: "G1" });
    expect(await winnerWs.nextError()).toEqual({ type: "error", error: "not_your_turn" });
    // 獲得済みの選手は指名できない
    loserWs.send({ type: "pick", playerId: "F1" });
    expect(await loserWs.nextError()).toEqual({ type: "error", error: "already_taken" });
    loserWs.send({ type: "pick", playerId: "F2" });
    const second = await hostWs.nextState((v) => v.phase === "revealing");
    expect(second.reveal).toMatchObject({ round: 1, lotteries: [], picks: [{ participantId: loserId, playerId: "F2" }] });

    expect(await alarm(host.roomId)).toBe(true);
    const next = await hostWs.nextState((v) => v.phase === "picking");
    expect(next).toMatchObject({ round: 2, pickerIds: [host.participantId, guest.participantId] });
    hostWs.close();
    guestWs.close();
  });

  it("開始時の選手一覧をルームに保存し、マスタが変わっても同じものを返す", async () => {
    const host = await createRoom();
    // 開始前はまだない
    expect((await exports.default.fetch(`${BASE}/${host.roomId}/players`)).status).toBe(404);

    await joinRoom(host.roomId, "はなこ");
    const ws = await connect(host.roomId);
    ws.send({ type: "hello", token: host.token });
    await ws.nextState();
    ws.send({ type: "start" });
    await ws.nextState((v) => v.phase === "formation");

    await env.DB.prepare("DELETE FROM players WHERE id = 'G1'").run();
    const res = await exports.default.fetch(`${BASE}/${host.roomId}/players`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as PlayersResponse;
    expect(body.players.map((p) => p.id)).toContain("G1");
    expect(body.clubs).toHaveLength(2);
    ws.close();
  });
});

describe("枠の移動", () => {
  it("獲得した選手を同じポジションの空き枠へ動かせる", async () => {
    const { host, hostWs, guestWs } = await startDraft();
    hostWs.send({ type: "pick", playerId: "F1" });
    guestWs.send({ type: "pick", playerId: "F2" });
    await hostWs.nextState((v) => v.phase === "revealing");
    // 4-4-2 の FW は 9・10。演出中でも動かせる
    hostWs.send({ type: "move", from: 9, to: 10 });
    const view = await guestWs.nextState((v) => v.acquisitions.some((a) => a.slot === 10));
    expect(view.acquisitions.find((a) => a.participantId === host.participantId)).toMatchObject({ playerId: "F1", slot: 10 });
    // GK の枠へは動かせない
    hostWs.send({ type: "move", from: 10, to: 0 });
    expect(await hostWs.nextError()).toEqual({ type: "error", error: "invalid_move" });
    hostWs.close();
    guestWs.close();
  });
});

describe("ホストの操作（F15）", () => {
  it("代理指名：ランダムでも選手を選んでも、本人の代わりに確定できる", async () => {
    const { host, guest, hostWs, guestWs } = await startDraft();
    // ホスト以外はできない
    guestWs.send({ type: "proxyPick", targetId: host.participantId, playerId: null });
    expect(await guestWs.nextError()).toEqual({ type: "error", error: "not_host" });

    hostWs.send({ type: "proxyPick", targetId: guest.participantId, playerId: null });
    const view = await guestWs.nextState((v) => v.myPick !== null);
    // ランダムに選ばれた選手は、本人の画面にだけ見える
    expect(["G1", "G2", "G3", "F1", "F2"]).toContain(view.myPick);

    // 全員の確定がそろえば、代理指名でも一斉公開に進む
    hostWs.send({ type: "proxyPick", targetId: host.participantId, playerId: view.myPick === "G1" ? "G2" : "G1" });
    const revealed = await hostWs.nextState((v) => v.phase === "revealing");
    expect(revealed.reveal!.picks).toHaveLength(2);
    hostWs.close();
    guestWs.close();
  });

  it("キック：外された人は切断され、獲得した選手は解放される", async () => {
    const { host, guest, hostWs, guestWs } = await startDraft();
    hostWs.send({ type: "pick", playerId: "F1" });
    guestWs.send({ type: "pick", playerId: "F2" });
    await hostWs.nextState((v) => v.phase === "revealing");
    // 演出中は外せない
    hostWs.send({ type: "kick", targetId: guest.participantId });
    expect(await hostWs.nextError()).toEqual({ type: "error", error: "busy" });
    await alarm(host.roomId);
    await hostWs.nextState((v) => v.round === 2);

    // ホストは外せない・ホスト以外は外せない
    hostWs.send({ type: "kick", targetId: host.participantId });
    expect(await hostWs.nextError()).toEqual({ type: "error", error: "cannot_kick_host" });

    hostWs.send({ type: "kick", targetId: guest.participantId });
    expect(await guestWs.nextError()).toEqual({ type: "error", error: "kicked" });
    const view = await hostWs.nextState((v) => v.participants.length === 1);
    expect(view.acquisitions.map((a) => a.playerId)).toEqual(["F1"]);
    expect(view.pickerIds).toEqual([host.participantId]);

    // 同じ token でつなぎ直しても入れない
    const again = await connect(host.roomId);
    again.send({ type: "hello", token: guest.token });
    expect(await again.next()).toEqual({ type: "error", error: "kicked" });
    hostWs.close();
  });

  it("キック：残りの全員が確定済みなら、そのまま一斉公開に進む", async () => {
    const { guest, hostWs, guestWs } = await startDraft();
    hostWs.send({ type: "pick", playerId: "F1" });
    await hostWs.nextState((v) => v.myPick !== null);
    hostWs.send({ type: "kick", targetId: guest.participantId });
    const view = await hostWs.nextState((v) => v.phase === "revealing");
    expect(view.reveal!.picks.map((p) => p.playerId)).toEqual(["F1"]);
    hostWs.close();
    guestWs.close();
  });
});

describe("ルームの自動削除（F13）", () => {
  it("期限が過ぎたらアラームでルームを削除し、接続も切る", async () => {
    const host = await createRoom();
    const ws = await connect(host.roomId);
    ws.send({ type: "hello", token: host.token });
    await ws.nextState();

    // 期限前のアラームでは消えない
    await alarm(host.roomId);
    expect((await exports.default.fetch(`${BASE}/${host.roomId}`)).status).toBe(200);

    // 作成日時を31日前にずらす
    await runInDurableObject(stub(host.roomId), (instance) => {
      const room = instance as unknown as { state: { createdAt: string } };
      room.state.createdAt = new Date(Date.now() - 31 * 24 * 60 * 60 * 1000).toISOString();
    });
    await alarm(host.roomId);
    expect(await ws.nextError()).toEqual({ type: "error", error: "room_not_found" });
    expect((await exports.default.fetch(`${BASE}/${host.roomId}`)).status).toBe(404);
  });
});
