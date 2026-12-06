import type { ClubSummary, PlayerSummary, PlayersResponse } from "../shared/api";
import { playablePositions, type Position } from "../shared/data";

type ClubRow = {
  id: string;
  name: string;
  short_name: string;
  tla: string;
  name_ja: string;
  logo: string | null;
  color: string;
};

type PlayerRow = {
  id: string;
  club_id: string;
  name: string;
  name_ja: string;
  position: Position;
  other_positions: string;
  shirt_number: number | null;
  nationality: string;
};

/** D1 から、クラブ一覧と在籍中の選手一覧を取得する */
export async function loadPlayers(db: D1Database): Promise<PlayersResponse> {
  const [clubs, players] = await db.batch<ClubRow | PlayerRow>([
    db.prepare("SELECT id, name, short_name, tla, name_ja, logo, color FROM clubs ORDER BY name"),
    db.prepare(
      `SELECT id, club_id, name, name_ja, position, other_positions, shirt_number, nationality FROM players
       WHERE active = 1
       ORDER BY club_id, CASE position WHEN 'GK' THEN 0 WHEN 'DF' THEN 1 WHEN 'MF' THEN 2 ELSE 3 END, shirt_number`,
    ),
  ]);
  return {
    clubs: (clubs?.results as ClubRow[]).map(
      (c): ClubSummary => ({
        id: c.id,
        name: c.name,
        shortName: c.short_name,
        tla: c.tla,
        nameJa: c.name_ja,
        logo: c.logo,
        color: c.color,
      }),
    ),
    players: (players?.results as PlayerRow[]).map(
      (p): PlayerSummary => ({
        id: p.id,
        clubId: p.club_id,
        name: p.name,
        nameJa: p.name_ja,
        position: p.position,
        positions: playablePositions({
          position: p.position,
          otherPositions: p.other_positions ? (p.other_positions.split(",") as Position[]) : [],
        }),
        shirtNumber: p.shirt_number,
        nationality: p.nationality,
      }),
    ),
  };
}
