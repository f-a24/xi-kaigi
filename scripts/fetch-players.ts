// 英語版 Wikipedia の各クラブ記事のスカッド表から選手一覧を取得し、data/players.json を更新する（npm run fetch-players）
// SPEC §6.3「取り込みの手順」の 1。日本語名の変換と確認（2・3）は、このあと人と Claude Code が行う
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { POSITIONS, type Club, type Player } from "../src/shared/data.ts";
import { jaNameFromTitle, localId, parseSquad, type ParsedPlayer } from "./lib/wikipedia.ts";

const ROOT = path.resolve(import.meta.dirname, "..");
const CLUBS_FILE = path.join(ROOT, "data/clubs.json");
const PLAYERS_FILE = path.join(ROOT, "data/players.json");
const API = "https://en.wikipedia.org/w/api.php";
// Wikimedia の User-Agent ポリシーに従い、用途がわかる名前と連絡先（リポジトリの URL）を付ける
const USER_AGENT = "xi-kaigi-data-script/0.1 (https://github.com/f-a24/xi-kaigi; personal non-commercial hobby project)";
const REQUEST_INTERVAL_MS = 1000;
/** これより少ない人数しか取れなかったクラブは、解析失敗とみなして更新しない */
const MIN_SQUAD_SIZE = 15;

async function api(params: Record<string, string>): Promise<any> {
  const url = `${API}?${new URLSearchParams({ format: "json", formatversion: "2", ...params })}`;
  const res = await fetch(url, { headers: { "User-Agent": USER_AGENT } });
  if (!res.ok) throw new Error(`Wikipedia API エラー（${res.status}）`);
  return res.json();
}

/** 記事名ごとに Wikidata の ID と日本語版の記事名を取得する（リダイレクトは解決する） */
async function resolveTitles(titles: string[]): Promise<Map<string, { qid: string | null; ja: string | null }>> {
  const result = new Map<string, { qid: string | null; ja: string | null }>();
  for (let i = 0; i < titles.length; i += 50) {
    const chunk = titles.slice(i, i + 50);
    const data = await api({
      action: "query",
      titles: chunk.join("|"),
      prop: "pageprops|langlinks",
      ppprop: "wikibase_item",
      lllang: "ja",
      lllimit: "max",
      redirects: "1",
    });
    // 入力した記事名 → 最終的な記事名（正規化・リダイレクトをたどる）
    const alias = new Map<string, string>();
    for (const n of data.query.normalized ?? []) alias.set(n.from, n.to);
    for (const r of data.query.redirects ?? []) alias.set(r.from, r.to);
    const resolve = (t: string) => {
      let cur = t;
      for (let k = 0; k < 5 && alias.has(cur); k++) cur = alias.get(cur)!;
      return cur;
    };
    const pages = new Map<string, any>();
    for (const p of data.query.pages ?? []) pages.set(p.title, p);
    for (const t of chunk) {
      const p = pages.get(resolve(t));
      result.set(t, {
        qid: p?.pageprops?.wikibase_item ?? null,
        ja: p?.langlinks?.[0]?.title ?? null,
      });
    }
    await sleep(REQUEST_INTERVAL_MS);
  }
  return result;
}

/** 1選手1行の JSON にする（差分と目視確認をしやすくするため） */
function formatPlayers(players: Player[]): string {
  return `[\n${players.map((p) => `  ${JSON.stringify(p)}`).join(",\n")}\n]\n`;
}

async function main() {
  const clubs = JSON.parse(await readFile(CLUBS_FILE, "utf8")) as Club[];
  const previous: Player[] = await readFile(PLAYERS_FILE, "utf8").then(
    (s) => JSON.parse(s) as Player[],
    () => [],
  );
  const prevById = new Map(previous.map((p) => [p.id, p]));
  const now = new Date().toISOString();

  // 1. 20クラブの記事本文を1回のリクエストでまとめて取得する
  const data = await api({
    action: "query",
    prop: "revisions",
    rvprop: "content",
    rvslots: "main",
    titles: clubs.map((c) => c.wikipediaTitle).join("|"),
    redirects: "1",
  });
  const textByTitle = new Map<string, string>();
  for (const p of data.query.pages) textByTitle.set(p.title, p.revisions?.[0]?.slots?.main?.content ?? "");
  await sleep(REQUEST_INTERVAL_MS);

  // 2. スカッド表を解析する
  const squads = new Map<string, ParsedPlayer[]>();
  const skippedClubs = new Set<string>();
  for (const club of clubs) {
    const squad = parseSquad(textByTitle.get(club.wikipediaTitle) ?? "");
    if (squad.length < MIN_SQUAD_SIZE) {
      console.warn(`[警告] ${club.name}：${squad.length}人しか取れなかったため、このクラブは前回のデータを残します`);
      skippedClubs.add(club.id);
      continue;
    }
    squads.set(club.id, squad);
    console.log(`[ok] ${club.name}：${squad.length}人`);
  }

  // 3. 選手記事から Wikidata の ID と日本語版の記事名を取得する
  const titles = [...new Set([...squads.values()].flat().flatMap((p) => (p.title ? [p.title] : [])))];
  const resolved = await resolveTitles(titles);

  // 4. 前回のデータと突き合わせて更新する
  const next = new Map<string, Player>();
  const warnings: string[] = [];
  for (const [clubId, squad] of squads) {
    for (const sp of squad) {
      const info = sp.title ? resolved.get(sp.title) : undefined;
      const id = info?.qid ?? localId(clubId, sp.display);
      if (!info?.qid) warnings.push(`${sp.display}（${clubId}）：Wikidata の ID が取れないため独自ID ${id} を使います`);
      if (next.has(id)) {
        warnings.push(`${sp.display}：複数のクラブのスカッド表に載っています（${next.get(id)!.clubId} を採用）`);
        continue;
      }
      const prev = prevById.get(id);
      const jaDraft = info?.ja ? jaNameFromTitle(info.ja) : null;
      const player: Player = {
        id,
        league: clubs.find((c) => c.id === clubId)!.league,
        clubId,
        name: sp.display,
        // 付けてある日本語名は残す。まだなければ日本語版の記事名を下書きにする
        nameJa: prev?.nameJa ?? jaDraft,
        jaWikiTitle: info?.ja ?? null,
        needsReview: prev ? prev.needsReview : false,
        position: sp.pos,
        // 経験ポジションは npm run fetch-positions で更新する。ここでは前回の値を残す
        ...(prev?.otherPositions ? { otherPositions: prev.otherPositions } : {}),
        ...(prev?.infoboxPosition !== undefined ? { infoboxPosition: prev.infoboxPosition } : {}),
        shirtNumber: sp.no,
        nationality: sp.nat,
        active: true,
        enWikiTitle: sp.title,
        ...(prev?.overrides ? { overrides: prev.overrides } : {}),
        updatedAt: now,
      };
      Object.assign(player, prev?.overrides ?? {});
      next.set(id, player);
    }
  }
  // 解析をスキップしたクラブの選手は前回のまま残す
  for (const p of previous) {
    if (skippedClubs.has(p.clubId) && !next.has(p.id)) next.set(p.id, p);
  }
  // スカッド表から消えた選手は削除せず active = false にする
  for (const p of previous) {
    if (!next.has(p.id)) next.set(p.id, { ...p, active: false, updatedAt: now });
  }

  const clubOrder = new Map(clubs.map((c, i) => [c.id, i]));
  const posOrder = new Map(POSITIONS.map((p, i) => [p, i]));
  const players = [...next.values()].sort(
    (a, b) =>
      Number(b.active) - Number(a.active) ||
      (clubOrder.get(a.clubId) ?? 99) - (clubOrder.get(b.clubId) ?? 99) ||
      (posOrder.get(a.position) ?? 9) - (posOrder.get(b.position) ?? 9) ||
      (a.shirtNumber ?? 999) - (b.shirtNumber ?? 999),
  );
  await writeFile(PLAYERS_FILE, formatPlayers(players));

  const active = players.filter((p) => p.active);
  const added = active.filter((p) => !prevById.has(p.id)).length;
  const left = players.filter((p) => !p.active && prevById.get(p.id)?.active).length;
  const noJa = active.filter((p) => !p.nameJa).length;
  for (const w of warnings) console.warn(`[注意] ${w}`);
  console.log(`\n在籍 ${active.length}人（新規 ${added}人、スカッド表から外れた選手 ${left}人）`);
  console.log(`日本語名がまだない選手：${noJa}人`);
}

if (import.meta.main) await main();
