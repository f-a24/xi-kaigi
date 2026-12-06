// TheSportsDB からクラブのバッジ画像を取得し、規約に従い改変せずに public/logos/ に保存する（npm run fetch-logos）
// england-football-map（https://github.com/f-a24/england-football-map）の scripts/fetch-logos.ts をもとにしている
import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import type { Club } from "../src/shared/data.ts";

type Team = {
  strTeam?: string | null;
  strCountry?: string | null;
  strSport?: string | null;
  strGender?: string | null;
  strBadge?: string | null;
};

const API_KEY = "123"; // TheSportsDB 無料版の共有キー
const ROOT = path.resolve(import.meta.dirname, "..");
const OUT_DIR = path.join(ROOT, "public/logos");
const REQUEST_INTERVAL_MS = 2500; // 無料版のレート制限（30リクエスト/分）への配慮
const RETRY_WAIT_MS = 60_000; // 429 を受けたときの待ち時間
const MAX_RETRIES = 3;

// 名前で検索すると同名の別競技チームしか返らないクラブは、TheSportsDB のチーム ID で直接引く
// （無料版の検索は 1 件しか返さない。例：Nottingham Forest はネットボールのチームが返る）
const TEAM_IDS: Record<string, string> = {
  "nottingham-forest": "133720",
};

// 使い方：npm run fetch-logos            … ロゴがまだないクラブだけ取得する
//         npm run fetch-logos -- --force … 全クラブを取り直す
//         npm run fetch-logos -- chelsea brighton … 指定したクラブだけ取り直す
const args = process.argv.slice(2);
const force = args.includes("--force");
const only = new Set(args.filter((a) => !a.startsWith("--")));

/** 男子のイングランドのサッカーチームか（女子チームを誤って選ばないため） */
function isMensEnglishFootballTeam(t: Team): boolean {
  return (
    t.strCountry === "England" &&
    t.strSport === "Soccer" &&
    t.strGender !== "Female" &&
    !/\b(women|ladies|wfc|u\d{2})\b/i.test(t.strTeam ?? "")
  );
}

function searchTeam(name: string): Promise<Team | null> {
  return requestTeam(`searchteams.php?t=${encodeURIComponent(name)}`);
}

function lookupTeam(id: string): Promise<Team | null> {
  return requestTeam(`lookupteam.php?id=${encodeURIComponent(id)}`);
}

/** API を呼び、男子のイングランドのサッカーチームだけを返す（429 のときは待って再試行する） */
async function requestTeam(endpoint: string): Promise<Team | null> {
  const url = `https://www.thesportsdb.com/api/v1/json/${API_KEY}/${endpoint}`;
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url);
    if (res.status === 429 && attempt < MAX_RETRIES) {
      console.warn(`  レート制限（429）。${RETRY_WAIT_MS / 1000}秒待って再試行します`);
      await sleep(RETRY_WAIT_MS);
      continue;
    }
    if (!res.ok) throw new Error(`API エラー（${res.status}）`);
    const data = (await res.json()) as { teams: Team[] | null };
    return (data.teams ?? []).find(isMensEnglishFootballTeam) ?? null;
  }
}

async function exists(file: string): Promise<boolean> {
  return access(file).then(
    () => true,
    () => false,
  );
}

async function main() {
  const clubs = JSON.parse(await readFile(path.join(ROOT, "data/clubs.json"), "utf8")) as Club[];
  await mkdir(OUT_DIR, { recursive: true });
  const failed: string[] = [];

  for (const club of clubs) {
    const dest = path.join(OUT_DIR, `${club.id}.png`);
    if (only.size > 0 ? !only.has(club.id) : !force && (await exists(dest))) continue;
    try {
      // 正式名 →「&」を「and」にした名前 → 略称の順に探す
      // （例：Brighton & Hove Albion → Brighton and Hove Albion、AFC Bournemouth → Bournemouth）
      const names = [...new Set([club.name, club.name.replaceAll("&", "and"), club.shortName])];
      const teamId = TEAM_IDS[club.id];
      let team: Team | null = teamId ? await lookupTeam(teamId) : null;
      for (const [i, name] of (teamId ? [] : names).entries()) {
        if (i > 0) await sleep(REQUEST_INTERVAL_MS);
        team = await searchTeam(name);
        if (team?.strBadge) break;
      }
      if (!team?.strBadge) {
        console.warn(`[見つからない] ${club.name}`);
        failed.push(club.id);
      } else {
        const res = await fetch(team.strBadge);
        if (!res.ok) throw new Error(`画像の取得に失敗（${res.status}）`);
        await writeFile(dest, Buffer.from(await res.arrayBuffer()));
        console.log(`[ok] ${club.name} → logos/${club.id}.png（${team.strTeam}：${team.strBadge}）`);
      }
    } catch (err) {
      console.error(`[エラー] ${club.name}: ${err instanceof Error ? err.message : err}`);
      failed.push(club.id);
    }
    await sleep(REQUEST_INTERVAL_MS);
  }

  console.log(`\n完了（失敗 ${failed.length} 件）`);
  if (failed.length > 0) {
    console.log("要確認（data/clubs.json の logo を null にするか、手で対応する）:", failed.join(", "));
    process.exitCode = 1;
  }
}

await main();
