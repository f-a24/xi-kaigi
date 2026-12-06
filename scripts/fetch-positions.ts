// 選手記事のプロフィール欄から経験ポジションを取得し、data/players.json の otherPositions を更新する（npm run fetch-positions）
// SPEC §6.3。スカッド表の取り込み（npm run fetch-players）のあとにも実行する
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import type { Player } from "../src/shared/data.ts";
import { parseInfoboxPosition, positionCategories } from "./lib/positions.ts";

const ROOT = path.resolve(import.meta.dirname, "..");
const PLAYERS_FILE = path.join(ROOT, "data/players.json");
const API = "https://en.wikipedia.org/w/api.php";
// Wikimedia の User-Agent ポリシーに従い、用途がわかる名前と連絡先（リポジトリの URL）を付ける
const USER_AGENT = "xi-kaigi-data-script/0.1 (https://github.com/f-a24/xi-kaigi; personal non-commercial hobby project)";
const REQUEST_INTERVAL_MS = 1000;
/** 本文を取得できるのは1回のリクエストで50記事まで */
const BATCH_SIZE = 50;

async function fetchWikitexts(titles: string[]): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  for (let i = 0; i < titles.length; i += BATCH_SIZE) {
    const chunk = titles.slice(i, i + BATCH_SIZE);
    const params = new URLSearchParams({
      action: "query",
      format: "json",
      formatversion: "2",
      prop: "revisions",
      rvprop: "content",
      rvslots: "main",
      redirects: "1",
      titles: chunk.join("|"),
    });
    const res = await fetch(`${API}?${params}`, { headers: { "User-Agent": USER_AGENT } });
    if (!res.ok) throw new Error(`Wikipedia API エラー（${res.status}）`);
    const data = (await res.json()) as any;
    // 入力した記事名 → 最終的な記事名（正規化・リダイレクトをたどる）
    const alias = new Map<string, string>();
    for (const n of data.query.normalized ?? []) alias.set(n.from, n.to);
    for (const r of data.query.redirects ?? []) alias.set(r.from, r.to);
    const texts = new Map<string, string>();
    for (const p of data.query.pages ?? []) texts.set(p.title, p.revisions?.[0]?.slots?.main?.content ?? "");
    for (const t of chunk) {
      let cur = t;
      for (let k = 0; k < 5 && alias.has(cur); k++) cur = alias.get(cur)!;
      const text = texts.get(cur);
      if (text !== undefined) result.set(t, text);
    }
    console.log(`[ok] ${Math.min(i + BATCH_SIZE, titles.length)} / ${titles.length}記事`);
    await sleep(REQUEST_INTERVAL_MS);
  }
  return result;
}

/** 1選手1行の JSON にする（fetch-players と同じ形） */
function formatPlayers(players: Player[]): string {
  return `[\n${players.map((p) => `  ${JSON.stringify(p)}`).join(",\n")}\n]\n`;
}

async function main() {
  const players = JSON.parse(await readFile(PLAYERS_FILE, "utf8")) as Player[];
  const targets = players.filter((p) => p.active && p.enWikiTitle);
  const texts = await fetchWikitexts([...new Set(targets.map((p) => p.enWikiTitle!))]);

  let multi = 0;
  const unknown: string[] = [];
  for (const p of targets) {
    const infobox = parseInfoboxPosition(texts.get(p.enWikiTitle!) ?? "");
    p.infoboxPosition = infobox;
    const categories = infobox ? positionCategories(infobox) : [];
    if (infobox && categories.length === 0) unknown.push(`${p.name}：「${infobox}」`);
    p.otherPositions = categories.filter((c) => c !== p.position);
    // 手で直した値を優先する
    if (p.overrides?.otherPositions) p.otherPositions = p.overrides.otherPositions;
    if (p.otherPositions.length > 0) multi++;
  }
  await writeFile(PLAYERS_FILE, formatPlayers(players));

  for (const u of unknown) console.warn(`[注意] ポジションを読み取れませんでした：${u}`);
  console.log(`\n${targets.length}人中、複数のポジションに置ける選手：${multi}人`);
  console.log(`プロフィール欄が取れなかった選手：${targets.filter((p) => !p.infoboxPosition).length}人`);
}

if (import.meta.main) await main();
