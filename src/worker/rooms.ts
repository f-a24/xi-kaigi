// ルームの HTTP API（F1・F2）と WebSocket の入口
import { Hono, type Context } from "hono";
import { CLUB_LIMITS, type ClubLimit } from "../game";
import {
  ROOM_ID_ALPHABET,
  ROOM_ID_PATTERN,
  type CreateRoomRequest,
  type ErrorResponse,
  type RoomError,
} from "../shared/room";

type AppContext = Context<{ Bindings: Env }>;

export const rooms = new Hono<{ Bindings: Env }>();

function newRoomId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  return Array.from(bytes, (b) => ROOM_ID_ALPHABET[b % ROOM_ID_ALPHABET.length]).join("");
}

function roomStub(env: Env, roomId: string) {
  return env.ROOM.get(env.ROOM.idFromName(roomId));
}

const STATUS: Partial<Record<RoomError, 400 | 401 | 404 | 409 | 500>> = {
  room_not_found: 404,
  unauthorized: 401,
  room_full: 409,
  not_in_lobby: 409,
  name_taken: 409,
  server_error: 500,
};

function error(c: AppContext, err: RoomError) {
  return c.json({ error: err } satisfies ErrorResponse, STATUS[err] ?? 400);
}

async function readJson(c: AppContext): Promise<Record<string, unknown> | null> {
  try {
    const body = (await c.req.json()) as unknown;
    return typeof body === "object" && body !== null ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function isClubLimit(value: unknown): value is ClubLimit {
  return (CLUB_LIMITS as readonly unknown[]).includes(value);
}

// ルームを作る（F1）
rooms.post("/", async (c) => {
  const body = await readJson(c);
  if (!body || typeof body.name !== "string" || !isClubLimit(body.clubLimit)) return error(c, "invalid_request");
  const req: CreateRoomRequest = { name: body.name, clubLimit: body.clubLimit };
  const roomId = newRoomId();
  const result = await roomStub(c.env, roomId).create(roomId, req);
  return result.ok ? c.json(result.value, 201) : error(c, result.error);
});

// ルーム ID の形をしていなければ、Durable Object を作らずに 404 を返す
rooms.use("/:roomId/*", async (c, next) => {
  if (!ROOM_ID_PATTERN.test(c.req.param("roomId") ?? "")) return error(c, "room_not_found");
  await next();
});
rooms.use("/:roomId", async (c, next) => {
  if (!ROOM_ID_PATTERN.test(c.req.param("roomId"))) return error(c, "room_not_found");
  await next();
});

// 参加画面に出すルームの情報（S2）
rooms.get("/:roomId", async (c) => {
  const roomId = c.req.param("roomId");
  const summary = await roomStub(c.env, roomId).summary(roomId);
  return summary ? c.json(summary, 200, { "Cache-Control": "no-store" }) : error(c, "room_not_found");
});

// ルームに参加する（F2）
rooms.post("/:roomId/join", async (c) => {
  const body = await readJson(c);
  if (!body || typeof body.name !== "string") return error(c, "invalid_request");
  const roomId = c.req.param("roomId");
  const result = await roomStub(c.env, roomId).join(roomId, body.name);
  return result.ok ? c.json(result.value, 201) : error(c, result.error);
});

// ドラフト開始時に保存した選手・クラブ一覧（S5 の選手リスト）。ドラフト中は変わらないので長めにキャッシュさせる
rooms.get("/:roomId/players", async (c) => {
  const json = await roomStub(c.env, c.req.param("roomId")).players();
  if (!json) return error(c, "room_not_found");
  return c.body(json, 200, { "Content-Type": "application/json", "Cache-Control": "private, max-age=86400" });
});

// WebSocket はそのまま Durable Object に渡す
rooms.get("/:roomId/ws", async (c) => {
  if (c.req.header("Upgrade") !== "websocket") return c.text("WebSocket で接続してください", 426);
  return roomStub(c.env, c.req.param("roomId")).fetch(c.req.raw);
});
