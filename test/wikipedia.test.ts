import { describe, expect, it } from "vitest";
import { jaNameFromTitle, localId, parseSquad, splitTemplateArgs } from "../scripts/lib/wikipedia";

describe("splitTemplateArgs", () => {
  it("リンクの中の | では分割しない", () => {
    expect(splitTemplateArgs("no=4|nat=ENG|pos=DF|name=[[Ben White (footballer)|Ben White]]")).toEqual({
      no: "4",
      nat: "ENG",
      pos: "DF",
      name: "[[Ben White (footballer)|Ben White]]",
    });
  });
});

describe("parseSquad", () => {
  const article = `
== History ==
{{Fs start}}
{{Fs player|no=99|nat=ENG|pos=FW|name=[[Old Legend]]}}
{{Fs end}}

== Players ==
=== First-team squad ===
{{updated|3 September 2026}}
{{Fs start|bg=CC0000|color=FFFFFF}}
{{Fs player|no=1|nat=ESP|pos=GK|name=[[David Raya]]}}
{{Fs player|no=4|nat=ENG|pos=DF|name=[[Ben White (footballer)|Ben White]]}}
{{Fs mid}}
{{football squad player|no=7|nat=eng|pos=FW|name=[[Bukayo Saka]]|other=vice-captain}}
{{Fs player|no=|nat=ENG|pos=MF|name=Unlinked Youngster}}
{{Fs player|no=50|nat=ENG|pos=XX|name=[[Unknown Position]]}}
{{Fs end}}

;Out on loan
{{Fs start}}
{{Fs player|no=18|nat=ENG|pos=FW|name=[[Loaned Out]]}}
{{Fs end}}
`;

  it("トップチームの表だけを解析し、レンタル中の選手や他の節の表は含めない", () => {
    expect(parseSquad(article)).toEqual([
      { no: 1, nat: "ESP", pos: "GK", title: "David Raya", display: "David Raya" },
      { no: 4, nat: "ENG", pos: "DF", title: "Ben White (footballer)", display: "Ben White" },
      { no: 7, nat: "ENG", pos: "FW", title: "Bukayo Saka", display: "Bukayo Saka" },
      { no: null, nat: "ENG", pos: "MF", title: null, display: "Unlinked Youngster" },
    ]);
  });

  it("見出しが「Players」だけの記事でも解析できる", () => {
    const liverpoolStyle = `
== Players ==
{{Fs start}}
{{Fs player|no=1|nat=BRA|pos=GK|name=[[Alisson Becker]]}}
{{Fs end}}
`;
    expect(parseSquad(liverpoolStyle).map((p) => p.title)).toEqual(["Alisson Becker"]);
  });

  it("スカッド表がなければ空配列を返す", () => {
    expect(parseSquad("== History ==\nNo squad here.")).toEqual([]);
  });
});

describe("jaNameFromTitle", () => {
  it("末尾の括弧書きを取り除く", () => {
    expect(jaNameFromTitle("アダム・スミス (1991年生のサッカー選手)")).toBe("アダム・スミス");
    expect(jaNameFromTitle("カラム・ウィルソン（サッカー選手）")).toBe("カラム・ウィルソン");
    expect(jaNameFromTitle("三笘薫")).toBe("三笘薫");
  });
});

describe("localId", () => {
  it("アクセント記号を外して ID を作る", () => {
    expect(localId("fulham", "Álex Bortó")).toBe("local:fulham:alex-borto");
  });
});
