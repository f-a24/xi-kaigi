// 英語版 Wikipedia のクラブ記事を解析する純粋な関数群（scripts/fetch-players.ts から使う。テスト対象）
import { POSITIONS, type Position } from "../../src/shared/data.ts";

export type ParsedPlayer = {
  no: number | null;
  nat: string;
  pos: Position;
  /** 選手記事名。リンクがない選手は null */
  title: string | null;
  display: string;
};

/** テンプレート引数を | で分割する（[[A|B]] や {{...}} の中の | では分割しない） */
export function splitTemplateArgs(body: string): Record<string, string> {
  const parts: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of body) {
    if (ch === "[" || ch === "{") depth++;
    if (ch === "]" || ch === "}") depth--;
    if (ch === "|" && depth === 0) {
      parts.push(cur);
      cur = "";
    } else cur += ch;
  }
  parts.push(cur);
  const args: Record<string, string> = {};
  for (const p of parts) {
    const i = p.indexOf("=");
    if (i > 0) args[p.slice(0, i).trim()] = p.slice(i + 1).trim();
  }
  return args;
}

/** クラブ記事の本文から、トップチームのスカッド表（最初の Fs start〜Fs end）を解析する */
export function parseSquad(wikitext: string): ParsedPlayer[] {
  // 「First-team squad」「Current squad」の見出しを優先し、なければ「Players」見出し以降を探す
  const heading =
    wikitext.search(/\n=+\s*(First[- ]team squad|Current squad)\s*=+/i) >= 0
      ? wikitext.search(/\n=+\s*(First[- ]team squad|Current squad)\s*=+/i)
      : wikitext.search(/\n=+\s*Players\s*=+/i);
  if (heading < 0) return [];
  const start = wikitext.slice(heading).search(/\{\{\s*Fs start/i);
  if (start < 0) return [];
  const from = heading + start;
  const end = wikitext.slice(from).search(/\{\{\s*Fs end/i);
  const block = wikitext.slice(from, end < 0 ? undefined : from + end);

  const players: ParsedPlayer[] = [];
  for (const m of block.matchAll(/\{\{\s*(?:Fs player|football squad player)\s*\|([^\n]*)\}\}/gi)) {
    const args = splitTemplateArgs(m[1] ?? "");
    const pos = args.pos as Position;
    if (!POSITIONS.includes(pos)) continue;
    const link = (args.name ?? "").match(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/);
    const no = Number.parseInt(args.no ?? "", 10);
    players.push({
      no: Number.isNaN(no) ? null : no,
      nat: (args.nat ?? "").toUpperCase(),
      pos,
      title: link?.[1]?.trim() ?? null,
      display: (link ? (link[2] ?? link[1] ?? "") : (args.name ?? "")).trim(),
    });
  }
  return players;
}

/** 日本語版の記事名から、同姓同名を区別する括弧書きを取り除く（例：「ジョー・ゴメス (サッカー選手)」→「ジョー・ゴメス」） */
export function jaNameFromTitle(title: string): string {
  return title.replace(/\s*[（(][^（）()]*[）)]\s*$/, "").trim();
}

/** 記事のない選手用の独自ID */
export function localId(clubId: string, name: string): string {
  const slug = name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `local:${clubId}:${slug}`;
}
