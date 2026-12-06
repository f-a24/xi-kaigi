// data/clubs.json と data/players.json の内容を D1 に反映する（SPEC §6.3「取り込みの手順」の 4）
// 使い方：npm run db:seed:local（ローカル）／ npm run db:seed:remote（本番）
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Club, Player } from "../src/shared/data.ts";

const ROOT = path.resolve(import.meta.dirname, "..");
const DATABASE = "xi-kaigi";

/** SQL の値として書き出す */
function sql(value: string | number | boolean | null): string {
  if (value === null) return "NULL";
  if (typeof value === "boolean") return value ? "1" : "0";
  if (typeof value === "number") return String(value);
  return `'${value.replaceAll("'", "''")}'`;
}

export function buildSeedSql(clubs: Club[], players: Player[]): string {
  const lines: string[] = [];
  for (const c of clubs) {
    lines.push(
      `INSERT INTO clubs (id, league, name, short_name, tla, name_ja, wikipedia_title, logo, color) VALUES (${[
        c.id, c.league, c.name, c.shortName, c.tla, c.nameJa, c.wikipediaTitle, c.logo, c.color,
      ].map(sql).join(", ")}) ON CONFLICT (id) DO UPDATE SET league = excluded.league, name = excluded.name, short_name = excluded.short_name, tla = excluded.tla, name_ja = excluded.name_ja, wikipedia_title = excluded.wikipedia_title, logo = excluded.logo, color = excluded.color;`,
    );
  }
  for (const p of players) {
    if (!p.nameJa) throw new Error(`日本語名がない選手がいます：${p.name}（${p.id}）`);
    lines.push(
      `INSERT INTO players (id, league, club_id, name, name_ja, position, other_positions, shirt_number, nationality, active, updated_at) VALUES (${[
        p.id, p.league, p.clubId, p.name, p.nameJa, p.position, (p.otherPositions ?? []).join(","), p.shirtNumber, p.nationality, p.active, p.updatedAt,
      ].map(sql).join(", ")}) ON CONFLICT (id) DO UPDATE SET league = excluded.league, club_id = excluded.club_id, name = excluded.name, name_ja = excluded.name_ja, position = excluded.position, other_positions = excluded.other_positions, shirt_number = excluded.shirt_number, nationality = excluded.nationality, active = excluded.active, updated_at = excluded.updated_at;`,
    );
  }
  // JSON から消えた選手・クラブは D1 からも消す（JSON が正）
  lines.push(`DELETE FROM players WHERE id NOT IN (${players.map((p) => sql(p.id)).join(", ") || "''"});`);
  lines.push(`DELETE FROM clubs WHERE id NOT IN (${clubs.map((c) => sql(c.id)).join(", ") || "''"});`);
  return `${lines.join("\n")}\n`;
}

async function main() {
  const target = process.argv.includes("--remote") ? "--remote" : process.argv.includes("--local") ? "--local" : null;
  if (!target) {
    console.error("--local か --remote を指定してください");
    process.exitCode = 1;
    return;
  }
  const clubs = JSON.parse(await readFile(path.join(ROOT, "data/clubs.json"), "utf8")) as Club[];
  const players = JSON.parse(await readFile(path.join(ROOT, "data/players.json"), "utf8")) as Player[];
  const unknownClub = players.find((p) => !clubs.some((c) => c.id === p.clubId));
  if (unknownClub) throw new Error(`clubs.json にないクラブの選手がいます：${unknownClub.name}（${unknownClub.clubId}）`);

  const dir = await mkdtemp(path.join(tmpdir(), "xi-kaigi-seed-"));
  const file = path.join(dir, "seed.sql");
  try {
    await writeFile(file, buildSeedSql(clubs, players));
    const review = players.filter((p) => p.active && p.needsReview).length;
    if (review > 0) console.warn(`[注意] 日本語名が要確認のままの選手が ${review}人います`);
    console.log(`クラブ ${clubs.length}件・選手 ${players.length}件を ${target === "--remote" ? "本番" : "ローカル"}の D1 に反映します`);
    // npx を経由すると Windows ではシェルが必要になるため、wrangler を Node で直接起動する
    const wrangler = path.join(ROOT, "node_modules/wrangler/bin/wrangler.js");
    execFileSync(process.execPath, [wrangler, "d1", "execute", DATABASE, target, "--file", file, "--yes"], {
      cwd: ROOT,
      stdio: "inherit",
    });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

if (import.meta.main) await main();
