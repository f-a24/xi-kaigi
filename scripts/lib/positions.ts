// 英語版 Wikipedia の選手記事のプロフィール欄（Infobox football biography）の position から、
// 置けるポジションの大分類を取り出す（SPEC §6.3）
import type { Position } from "../../src/shared/data.ts";

/** 記事本文から、プロフィール欄の position の値を取り出す（リンクやテンプレートは外した文字列）。なければ null */
export function parseInfoboxPosition(wikitext: string): string | null {
  const match = wikitext.match(/\|\s*position\s*=\s*([^\n]*)/i);
  if (!match) return null;
  const text = match[1]!
    // [[記事名|表示名]] → 表示名、[[記事名]] → 記事名
    .replace(/\[\[(?:[^|\]]*\|)?([^\]]*)\]\]/g, "$1")
    // 注釈・テンプレート・HTML タグ
    .replace(/<ref[^>]*\/>|<ref[^>]*>.*?<\/ref>/gi, "")
    .replace(/\{\{[^}]*\}\}/g, "")
    .replace(/<br\s*\/?>/gi, ", ")
    .replace(/<[^>]*>/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[,;/]+$/, "")
    .trim();
  return text || null;
}

/**
 * ポジションの表記を大分類に変換する（GK → DF → MF → FW の順、重複なし）。
 * ウインガーは MF と FW の両方として扱う
 */
export function positionCategories(text: string): Position[] {
  const found = new Set<Position>();
  for (const raw of text.toLowerCase().split(/,|\/|;|\bor\b|\band\b|&/)) {
    const term = raw.trim();
    if (!term) continue;
    if (/goal ?keeper|keeper/.test(term)) found.add("GK");
    if (/back|defender|sweeper|libero|stopper|centre[- ]half|center[- ]half/.test(term)) found.add("DF");
    if (/midfield|playmaker|regista|winger|wide/.test(term)) found.add("MF");
    if (/forward|striker|winger|attacker/.test(term)) found.add("FW");
  }
  return (["GK", "DF", "MF", "FW"] as const).filter((p) => found.has(p));
}
