-- クラブマスタ（SPEC §6.2）
CREATE TABLE clubs (
  id TEXT PRIMARY KEY,
  league TEXT NOT NULL,
  name TEXT NOT NULL,
  short_name TEXT NOT NULL,
  tla TEXT NOT NULL,
  name_ja TEXT NOT NULL,
  wikipedia_title TEXT NOT NULL,
  logo TEXT,
  color TEXT NOT NULL
);

-- 選手マスタ（SPEC §6.1）
CREATE TABLE players (
  id TEXT PRIMARY KEY,
  league TEXT NOT NULL,
  club_id TEXT NOT NULL REFERENCES clubs (id),
  name TEXT NOT NULL,
  name_ja TEXT NOT NULL,
  position TEXT NOT NULL CHECK (position IN ('GK', 'DF', 'MF', 'FW')),
  shirt_number INTEGER,
  nationality TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  updated_at TEXT NOT NULL
);

CREATE INDEX players_active_club ON players (active, club_id);
