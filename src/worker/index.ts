import { Hono } from "hono";
import type { HealthResponse } from "../shared/api";
import { loadPlayers } from "./players";
import { rooms } from "./rooms";

// Durable Object のクラスは Worker のエントリーから export する必要がある
export { Room } from "./room";

const app = new Hono<{ Bindings: Env }>().basePath("/api");

app.route("/rooms", rooms);

// 疎通確認用
app.get("/health", (c) => {
  const body: HealthResponse = { ok: true, time: new Date().toISOString() };
  return c.json(body);
});

// 選手・クラブの一覧（在籍中の選手のみ）。データは移籍期間のあとにしか変わらないので短時間キャッシュさせる
app.get("/players", async (c) => {
  const body = await loadPlayers(c.env.DB);
  return c.json(body, 200, { "Cache-Control": "public, max-age=300" });
});

// 未定義の API は JSON で 404 を返す（index.html にフォールバックさせない）
app.notFound((c) => c.json({ error: "not_found" }, 404));

export default app satisfies ExportedHandler<Env>;
