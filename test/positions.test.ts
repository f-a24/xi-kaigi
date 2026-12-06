import { describe, expect, it } from "vitest";
import { parseInfoboxPosition, positionCategories } from "../scripts/lib/positions";

describe("プロフィール欄の position の取り出し", () => {
  it("リンク・テンプレート・注釈を外す", () => {
    const text = `{{Infobox football biography
| name = Wataru Endo
| position = [[Midfielder#Defensive midfielder|Defensive midfielder]] / [[Defender (association football)#Centre-back|Centre-back]]<ref>x</ref>
| currentclub = Liverpool
}}`;
    expect(parseInfoboxPosition(text)).toBe("Defensive midfielder / Centre-back");
  });

  it("改行タグは区切りにし、position がなければ null", () => {
    expect(parseInfoboxPosition("| position = [[Forward]]<br />[[Winger]]")).toBe("Forward, Winger");
    expect(parseInfoboxPosition("| name = x")).toBeNull();
  });
});

describe("ポジションの大分類への変換", () => {
  it.each([
    ["Goalkeeper", ["GK"]],
    ["Centre-back, right-back", ["DF"]],
    ["Right-back, right wing-back", ["DF"]],
    ["Defensive midfielder / Centre-back", ["DF", "MF"]],
    ["Attacking midfielder, Forward", ["MF", "FW"]],
    ["Striker", ["FW"]],
    // ウインガーは MF と FW の両方
    ["Right winger", ["MF", "FW"]],
    ["Left-Back, Midfielder", ["DF", "MF"]],
    ["Full back", ["DF"]],
    ["Winger or forward", ["MF", "FW"]],
  ])("%s → %j", (text, expected) => {
    expect(positionCategories(text)).toEqual(expected);
  });
});
