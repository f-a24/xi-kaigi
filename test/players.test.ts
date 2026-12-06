import { env, exports } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import type { PlayersResponse } from "../src/shared/api";

const NOW = "2026-12-04T00:00:00.000Z";

beforeEach(async () => {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM players"),
    env.DB.prepare("DELETE FROM clubs"),
    env.DB.prepare(
      `INSERT INTO clubs (id, league, name, short_name, tla, name_ja, wikipedia_title, logo, color) VALUES
       ('arsenal', 'PL', 'Arsenal', 'Arsenal', 'ARS', 'アーセナル', 'Arsenal F.C.', '/logos/arsenal.png', '#EF0107'),
       ('liverpool', 'PL', 'Liverpool', 'Liverpool', 'LIV', 'リヴァプール', 'Liverpool F.C.', NULL, '#C8102E')`,
    ),
    env.DB.prepare(
      `INSERT INTO players (id, league, club_id, name, name_ja, position, shirt_number, nationality, active, updated_at) VALUES
       ('Q1', 'PL', 'arsenal', 'Bukayo Saka', 'ブカヨ・サカ', 'FW', 7, 'ENG', 1, ?1),
       ('Q2', 'PL', 'arsenal', 'David Raya', 'ダビド・ラヤ', 'GK', 1, 'ESP', 1, ?1),
       ('Q3', 'PL', 'liverpool', 'Wataru Endo', '遠藤航', 'MF', 3, 'JPN', 1, ?1),
       ('Q4', 'PL', 'liverpool', 'Former Player', '元選手', 'DF', NULL, 'ENG', 0, ?1)`,
    ).bind(NOW),
  ]);
});

describe("GET /api/players", () => {
  it("経験ポジションは、主ポジションに続けて positions に入れる", async () => {
    await env.DB.prepare("UPDATE players SET other_positions = ? WHERE id = ?").bind("MF", "Q1").run();
    const body = (await (await exports.default.fetch("http://example.com/api/players")).json()) as PlayersResponse;
    expect(body.players.find((p) => p.id === "Q1")!.positions).toEqual(["FW", "MF"]);
  });

  it("クラブ一覧と在籍中の選手だけを返す", async () => {
    const res = await exports.default.fetch("http://example.com/api/players");
    expect(res.status).toBe(200);
    const body = (await res.json()) as PlayersResponse;

    expect(body.clubs.map((c) => c.id)).toEqual(["arsenal", "liverpool"]);
    expect(body.clubs[1]).toEqual({
      id: "liverpool",
      name: "Liverpool",
      shortName: "Liverpool",
      tla: "LIV",
      nameJa: "リヴァプール",
      logo: null,
      color: "#C8102E",
    });
    // active = 0 の選手は含まない
    expect(body.players.map((p) => p.id)).toEqual(["Q2", "Q1", "Q3"]);
    expect(body.players[2]).toEqual({
      id: "Q3",
      clubId: "liverpool",
      name: "Wataru Endo",
      nameJa: "遠藤航",
      position: "MF",
      positions: ["MF"],
      shirtNumber: 3,
      nationality: "JPN",
    });
  });

  it("クラブ内では GK → DF → MF → FW の順に並べる", async () => {
    const res = await exports.default.fetch("http://example.com/api/players");
    const body = (await res.json()) as PlayersResponse;
    const arsenal = body.players.filter((p) => p.clubId === "arsenal").map((p) => p.position);
    expect(arsenal).toEqual(["GK", "FW"]);
  });
});
