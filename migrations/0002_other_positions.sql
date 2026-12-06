-- 経験ポジション（主ポジション以外に置けるポジション）。カンマ区切り（例：'MF,FW'）。なければ空文字
ALTER TABLE players ADD COLUMN other_positions TEXT NOT NULL DEFAULT '';
