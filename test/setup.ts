import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";

// 各テストファイルの前に、テスト用 D1 にマイグレーションを適用する
await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
