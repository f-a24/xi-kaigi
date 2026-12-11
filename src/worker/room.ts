// ルームの Durable Object（1ルーム＝1インスタンス、SPEC §6.4・§7）
// 状態は SQLite に保存し、WebSocket は Hibernation API で受ける（待機中は課金されない）
import { DurableObject } from "cloudflare:workers";
import { loadPlayers } from "./players";
import {
  changeFormation,
  chooseFormation,
  confirmPick,
  createRoom,
  isFormationId,
  isReadyToReveal,
  join,
  kick,
  moveSlot,
  MAX_PARTICIPANTS,
  proceed,
  proxyPick,
  reveal,
  start,
  viewFor,
  type Catalog,
  type GameState,
  type Result,
} from "../game";
import type { PlayersResponse } from "../shared/api";
import {
  PING,
  PONG,
  presentationMs,
  ROOM_RETENTION_MS,
  type ClientMessage,
  type CreateRoomRequest,
  type MembershipResponse,
  type RoomError,
  type RoomSummary,
  type ServerMessage,
} from "../shared/room";

/** WebSocket に付けておく情報（休止から復帰しても残る） */
type Attachment = { participantId: string | null };

export type RoomResult<T> = { ok: true; value: T } | { ok: false; error: RoomError };

export class Room extends DurableObject<Env> {
  private state: GameState | null;
  /** 判定用の選手一覧（スナップショットから必要になったときに作る） */
  private catalog: Catalog | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.createTables();
    const sql = ctx.storage.sql;
    const row = sql.exec<{ state: string }>("SELECT state FROM room WHERE id = 1").toArray()[0];
    this.state = row ? (JSON.parse(row.state) as GameState) : null;
    // 接続を保つための ping には、休止したまま自動で応答する
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG));
  }

  /** テーブルを作る（削除したあとに同じインスタンスで作り直すこともあるので、何度呼んでもよい） */
  private createTables(): void {
    const sql = this.ctx.storage.sql;
    sql.exec(`CREATE TABLE IF NOT EXISTS room (id INTEGER PRIMARY KEY CHECK (id = 1), state TEXT NOT NULL)`);
    // token → 参加者 ID。token は本人確認にだけ使い、状態（配信するデータ）には入れない
    sql.exec(`CREATE TABLE IF NOT EXISTS members (token TEXT PRIMARY KEY, participant_id TEXT NOT NULL)`);
    // ドラフト開始時の選手・クラブ一覧（SPEC §7.1：ドラフト中にマスタが更新されても影響しないように）
    sql.exec(`CREATE TABLE IF NOT EXISTS snapshot (id INTEGER PRIMARY KEY CHECK (id = 1), data TEXT NOT NULL)`);
  }

  // -------------------------------------------------------------------------
  // RPC（Worker から呼ぶ）

  /** ルームを作り、ホストとして登録する（F1） */
  async create(roomId: string, req: CreateRoomRequest): Promise<RoomResult<MembershipResponse>> {
    if (this.state) return { ok: false, error: "invalid_request" };
    this.createTables();
    const hostId = crypto.randomUUID();
    const result = createRoom({
      hostId,
      hostName: req.name,
      settings: { clubLimit: req.clubLimit },
      now: new Date(),
    });
    if (!result.ok) return result;
    this.save(result.state);
    return { ok: true, value: { roomId, participantId: hostId, token: this.addMember(hostId) } };
  }

  /** 参加画面に出すルームの情報。ルームがなければ null */
  async summary(roomId: string): Promise<RoomSummary | null> {
    const state = this.state;
    if (!state) return null;
    return {
      roomId,
      phase: state.phase,
      settings: state.settings,
      hostName: state.participants.find((p) => p.id === state.hostId)?.name ?? "",
      participantNames: state.participants.map((p) => p.name),
      joinable: state.phase === "lobby" && state.participants.length < MAX_PARTICIPANTS,
    };
  }

  /** ルームに参加する（F2） */
  async join(roomId: string, name: string): Promise<RoomResult<MembershipResponse>> {
    if (!this.state) return { ok: false, error: "room_not_found" };
    const participantId = crypto.randomUUID();
    const result = join(this.state, { id: participantId, name });
    if (!result.ok) return result;
    this.save(result.state);
    const token = this.addMember(participantId);
    this.broadcast();
    return { ok: true, value: { roomId, participantId, token } };
  }

  /** ドラフト開始時に保存した選手・クラブ一覧。まだ開始していなければ null */
  async players(): Promise<string | null> {
    return this.state ? this.snapshotJson() : null;
  }

  // -------------------------------------------------------------------------
  // WebSocket

  override async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response("WebSocket で接続してください", { status: 426 });
    }
    if (!this.state) return new Response("room_not_found", { status: 404 });
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    // token は URL に載せず、接続後の hello メッセージで受け取る（ログに残さないため）
    server.serializeAttachment({ participantId: null } satisfies Attachment);
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    const message = parseMessage(raw);
    if (!message) return send(ws, { type: "error", error: "invalid_request" });

    if (message.type === "hello") {
      const participantId = this.memberOf(message.token);
      if (participantId === "kicked" || participantId === null) {
        const error = participantId ?? "unauthorized";
        send(ws, { type: "error", error });
        ws.close(4001, error);
        return;
      }
      ws.serializeAttachment({ participantId } satisfies Attachment);
      // 接続状態が変わったので全員に送り直す（本人には最新の状態が丸ごと届く：F12）
      this.broadcast();
      return;
    }

    const participantId = attachmentOf(ws).participantId;
    if (!participantId || !this.state) return send(ws, { type: "error", error: "unauthorized" });

    switch (message.type) {
      case "start": {
        if (participantId !== this.state.hostId || this.state.phase !== "lobby") {
          return this.apply(ws, start(this.state, participantId));
        }
        // 開始する前に、その時点の選手一覧をルームに保存する
        try {
          if (!this.snapshotJson()) await this.saveSnapshot();
        } catch (e) {
          console.error("選手一覧の保存に失敗しました", e);
          return send(ws, { type: "error", error: "server_error" });
        }
        // D1 を待つ間にほかの操作が入っているかもしれないので、最新の状態で開始する
        return this.apply(ws, start(this.state, participantId));
      }
      case "formation":
        // ドラフトが始まったあとは、獲得済みの選手を置き直して変更する
        return this.apply(
          ws,
          this.state.phase === "formation"
            ? chooseFormation(this.state, participantId, message.formation)
            : changeFormation(this.state, participantId, message.formation, this.getCatalog()),
        );
      case "pick":
        return this.apply(ws, confirmPick(this.state, participantId, message.playerId, this.getCatalog()));
      case "move":
        return this.apply(ws, moveSlot(this.state, participantId, message.from, message.to, this.getCatalog()));
      case "proxyPick":
        return this.apply(
          ws,
          proxyPick(this.state, participantId, message.targetId, message.playerId, this.getCatalog(), secureRandom),
        );
      case "kick": {
        const result = kick(this.state, participantId, message.targetId);
        // 外された人の接続を先に切る（再接続しても token は通らない）
        if (result.ok) this.disconnect(message.targetId, "kicked");
        return this.apply(ws, result);
      }
    }
  }

  /**
   * アラームは1つしかかけられないので、2つの用途を兼ねる。
   * - 期限（作成から ROOM_RETENTION_MS）が過ぎていたら、ルームを削除する（F13）
   * - 公開・抽選の演出が終わったら、次のフェーズに進める
   */
  override async alarm(): Promise<void> {
    const state = this.state;
    if (!state) return;
    if (Date.now() >= expiresAt(state)) return this.destroy();
    if (state.phase !== "revealing" && state.phase !== "lottery") {
      // 演出用のアラームが残っていた場合などは、期限にかけ直す
      await this.ctx.storage.setAlarm(expiresAt(state));
      return;
    }
    const result = proceed(state);
    if (!result.ok) return;
    this.save(result.state);
    this.broadcast();
  }

  override async webSocketClose(ws: WebSocket, code: number): Promise<void> {
    // 1005（理由なし）・1006（異常切断）は close() に渡せないので通常の終了コードで閉じる
    ws.close(code === 1005 || code === 1006 ? 1000 : code);
    this.broadcast(ws);
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    this.broadcast(ws);
  }

  // -------------------------------------------------------------------------

  /**
   * ゲームの操作の結果を反映する。失敗なら操作した人にだけエラーを返す。
   * 指名するべき全員が確定したら（本人の確定・代理指名・キックのどれでも）一斉公開する
   */
  private apply(ws: WebSocket, result: Result): void {
    if (!result.ok) return send(ws, { type: "error", error: result.error });
    let state = result.state;
    if (isReadyToReveal(state)) {
      // 抽選の乱数はここ（サーバー）で引く
      const revealed = reveal(state, this.getCatalog(), secureRandom);
      if (revealed.ok) state = revealed.state;
    }
    this.save(state);
    this.broadcast();
  }

  private save(state: GameState): void {
    const before = this.state;
    this.state = state;
    // フェーズが変わったらアラームをかけ直す：演出中は演出が終わる時刻、それ以外はルームの期限
    if (before?.phase !== state.phase || before?.reveal !== state.reveal) {
      const ms = presentationMs(state);
      void this.ctx.storage.setAlarm(ms > 0 ? Date.now() + ms : expiresAt(state));
    }
    this.ctx.storage.sql.exec(
      "INSERT INTO room (id, state) VALUES (1, ?) ON CONFLICT (id) DO UPDATE SET state = excluded.state",
      JSON.stringify(state),
    );
  }

  private snapshotJson(): string | null {
    return (
      this.ctx.storage.sql.exec<{ data: string }>("SELECT data FROM snapshot WHERE id = 1").toArray()[0]?.data ?? null
    );
  }

  private async saveSnapshot(): Promise<void> {
    const data = await loadPlayers(this.env.DB);
    this.ctx.storage.sql.exec(
      "INSERT INTO snapshot (id, data) VALUES (1, ?) ON CONFLICT (id) DO NOTHING",
      JSON.stringify(data),
    );
    this.catalog = null;
  }

  private getCatalog(): Catalog {
    if (!this.catalog) {
      const json = this.snapshotJson();
      const players = json ? (JSON.parse(json) as PlayersResponse).players : [];
      this.catalog = new Map(players.map((p) => [p.id, { id: p.id, clubId: p.clubId, positions: p.positions ?? [p.position] }]));
    }
    return this.catalog;
  }

  private addMember(participantId: string): string {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    const token = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    this.ctx.storage.sql.exec("INSERT INTO members (token, participant_id) VALUES (?, ?)", token, participantId);
    return token;
  }

  /** token の持ち主の参加者 ID。外された人なら "kicked"、知らない token なら null */
  private memberOf(token: unknown): string | "kicked" | null {
    if (typeof token !== "string" || !this.state) return null;
    const row = this.ctx.storage.sql
      .exec<{ participant_id: string }>("SELECT participant_id FROM members WHERE token = ?", token)
      .toArray()[0];
    const id = row?.participant_id;
    if (!id) return null;
    return this.state.participants.some((p) => p.id === id) ? id : "kicked";
  }

  /** 参加者の接続にエラーを送って切る（participantId が null なら全員） */
  private disconnect(participantId: string | null, error: RoomError): void {
    for (const ws of this.ctx.getWebSockets()) {
      const attached = attachmentOf(ws).participantId;
      if (participantId !== null && attached !== participantId) continue;
      send(ws, { type: "error", error });
      try {
        ws.close(4001, error);
      } catch {
        // すでに閉じている
      }
    }
  }

  /** 期限切れのルームを削除する（F13）。ストレージを空にすれば Durable Object も消える */
  private async destroy(): Promise<void> {
    this.disconnect(null, "room_not_found");
    this.state = null;
    this.catalog = null;
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }

  /** 本人確認が済んだ接続ごとに、その参加者から見える状態を送る */
  private broadcast(closing?: WebSocket): void {
    const state = this.state;
    if (!state) return;
    const sockets = this.ctx.getWebSockets().filter((ws) => ws !== closing);
    const connected = new Set(
      sockets.map((ws) => attachmentOf(ws).participantId).filter((id): id is string => id !== null),
    );
    for (const ws of sockets) {
      const { participantId } = attachmentOf(ws);
      if (participantId) send(ws, { type: "state", view: viewFor(state, participantId, connected) });
    }
  }
}

/** ルームを削除する時刻（ミリ秒） */
function expiresAt(state: GameState): number {
  return Date.parse(state.createdAt) + ROOM_RETENTION_MS;
}

/** 抽選用の乱数（暗号論的乱数から 0 以上 1 未満を作る） */
function secureRandom(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0]! / 2 ** 32;
}

function attachmentOf(ws: WebSocket): Attachment {
  return (ws.deserializeAttachment() as Attachment | null) ?? { participantId: null };
}

function send(ws: WebSocket, message: ServerMessage): void {
  try {
    ws.send(JSON.stringify(message));
  } catch {
    // 閉じかけの接続には送れない。次に接続したときに最新の状態を送るので無視してよい
  }
}

function parseMessage(raw: string | ArrayBuffer): ClientMessage | null {
  if (typeof raw !== "string") return null;
  try {
    const data = JSON.parse(raw) as unknown;
    if (typeof data !== "object" || data === null || !("type" in data)) return null;
    const message = data as {
      type: unknown;
      token?: unknown;
      formation?: unknown;
      playerId?: unknown;
      targetId?: unknown;
      from?: unknown;
      to?: unknown;
    };
    if (message.type === "hello" && typeof message.token === "string") return { type: "hello", token: message.token };
    if (message.type === "start") return { type: "start" };
    if (message.type === "formation" && isFormationId(message.formation)) {
      return { type: "formation", formation: message.formation };
    }
    if (message.type === "pick" && typeof message.playerId === "string") {
      return { type: "pick", playerId: message.playerId };
    }
    if (message.type === "proxyPick" && typeof message.targetId === "string") {
      const playerId = message.playerId;
      if (playerId === null || typeof playerId === "string") return { type: "proxyPick", targetId: message.targetId, playerId };
    }
    if (message.type === "move" && Number.isInteger(message.from) && Number.isInteger(message.to)) {
      return { type: "move", from: message.from as number, to: message.to as number };
    }
    if (message.type === "kick" && typeof message.targetId === "string") {
      return { type: "kick", targetId: message.targetId };
    }
    return null;
  } catch {
    return null;
  }
}
