// URL を LINE や X で送ったときのプレビュー画像（og:image）を作る。
// 1200×630 の PNG を public/og-image.png に書き出す（npm run make-og-image）
import sharp from "sharp";

const W = 1200;
const H = 630;
// 日本語は Windows・macOS・Linux それぞれのフォントを順に試す
const FONT = "'Yu Gothic', 'Hiragino Sans', 'Noto Sans CJK JP', 'Noto Sans JP', sans-serif";

// ピッチ（芝の縞・ライン）を背景に、アイコンとタイトルを並べる
const stripes = Array.from({ length: 8 }, (_, i) =>
  i % 2 === 0 ? `<rect x="${(W / 8) * i}" y="0" width="${W / 8}" height="${H}" fill="#047857"/>` : "",
).join("");

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="#059669"/>
  ${stripes}
  <g fill="none" stroke="#ffffff" stroke-opacity="0.35" stroke-width="5">
    <rect x="40" y="40" width="${W - 80}" height="${H - 80}" rx="8"/>
    <line x1="${W / 2}" y1="40" x2="${W / 2}" y2="${H - 40}"/>
    <circle cx="${W / 2}" cy="${H / 2}" r="110"/>
    <rect x="40" y="${H / 2 - 150}" width="140" height="300"/>
    <rect x="${W - 180}" y="${H / 2 - 150}" width="140" height="300"/>
  </g>
  <!-- 中央のカード -->
  <rect x="150" y="135" width="900" height="360" rx="36" fill="#ffffff"/>
  <!-- アイコン（favicon と同じ「11」） -->
  <g transform="translate(205 225)">
    <rect width="180" height="180" rx="40" fill="#059669"/>
    <rect x="17" y="17" width="146" height="146" rx="17" fill="none" stroke="#ffffff" stroke-opacity="0.45" stroke-width="7"/>
    <line x1="17" y1="90" x2="163" y2="90" stroke="#ffffff" stroke-opacity="0.45" stroke-width="7"/>
    <text x="90" y="124" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="96" font-weight="900" fill="#ffffff">11</text>
  </g>
  <text x="430" y="300" font-family="${FONT}" font-size="92" font-weight="bold" fill="#0f172a">イレブン会議</text>
  <text x="434" y="368" font-family="${FONT}" font-size="34" fill="#334155">プレミアリーグの選手で</text>
  <text x="434" y="416" font-family="${FONT}" font-size="34" fill="#334155">ベスト11をドラフトしよう</text>
</svg>`;

const out = new URL("../public/og-image.png", import.meta.url);
await sharp(Buffer.from(svg)).png().toFile(out.pathname.replace(/^\/([A-Za-z]:)/, "$1"));
console.log("public/og-image.png を書き出しました");
