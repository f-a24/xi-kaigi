// data/ 以下の JSON と D1 のマスタで共有する型（SPEC §6.1・§6.2）

export const POSITIONS = ["GK", "DF", "MF", "FW"] as const;
export type Position = (typeof POSITIONS)[number];

/** data/clubs.json の1件 */
export type Club = {
  id: string;
  league: string;
  name: string;
  shortName: string;
  /** 3文字の略称（例：ARS） */
  tla: string;
  nameJa: string;
  /** スカッド表を取る英語版 Wikipedia の記事名 */
  wikipediaTitle: string;
  /** ロゴ画像のパス。取得できなかったクラブは null */
  logo: string | null;
  /** ロゴがないときに出す略称バッジの背景色 */
  color: string;
};

/** 主ポジションと経験ポジションを合わせた、置けるポジション（主ポジションが先頭） */
export function playablePositions(player: Pick<Player, "position" | "otherPositions">): Position[] {
  return [player.position, ...(player.otherPositions ?? []).filter((p) => p !== player.position)];
}

/** data/players.json の1件 */
export type Player = {
  /** 選手記事に対応する Wikidata の ID（例：Q30007142）。記事のない選手は手で付けた独自ID */
  id: string;
  league: string;
  clubId: string;
  /** 英語の表示名 */
  name: string;
  /** 日本語表記。まだ付けていない選手は null */
  nameJa: string | null;
  /** 日本語版 Wikipedia の記事名（日本語名の下書き）。記事がなければ null */
  jaWikiTitle: string | null;
  /** 日本語名を人が確認すべきなら true */
  needsReview: boolean;
  /** スカッド表のポジション（主ポジション） */
  position: Position;
  /**
   * 主ポジションのほかに置けるポジション（経験ポジション）。
   * プロフィール欄の position から作る（npm run fetch-positions）
   */
  otherPositions?: Position[];
  /** プロフィール欄の position の元の表記（確認用）。取れなかったら null */
  infoboxPosition?: string | null;
  shirtNumber: number | null;
  /** FIFA の国コード（例：ENG、JPN） */
  nationality: string;
  /** 最新の取り込みでスカッド表に載っていたか */
  active: boolean;
  /** 英語版 Wikipedia の選手記事名（出典・再取得用）。記事がなければ null */
  enWikiTitle: string | null;
  /**
   * 手で直した値。取り込みのたびに Wikipedia の値より優先して適用する
   * （例：ポジションの分類を変えたいときに { "position": "FW" }）
   */
  overrides?: Partial<Pick<Player, "name" | "position" | "otherPositions" | "shirtNumber" | "nationality">>;
  updatedAt: string;
};
