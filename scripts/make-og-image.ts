// URL を LINE や X で送ったときのプレビュー画像（og:image）を作る。
// 1200×630 の PNG を public/og-image.png に書き出す（npm run make-og-image）
import sharp from "sharp";

const W = 1200;
const H = 630;
// 日本語は Windows・macOS・Linux それぞれのフォントを順に試す
const FONT = "'Yu Gothic', 'Hiragino Sans', 'Noto Sans CJK JP', 'Noto Sans JP', sans-serif";

// アプリと同じ色（src/client/index.css の @theme）
const INK = "#0f1b33";
const INK_STRIPE = "#13213d";
const INK_SUB = "#a3afc7";
const VOLT = "#e8ff3a";

// 濃紺のピッチ（うっすら縞とライン）を背景に、アイコンとタイトルを並べる
const stripes = Array.from({ length: 8 }, (_, i) =>
  i % 2 === 0 ? `<rect x="${(W / 8) * i}" y="0" width="${W / 8}" height="${H}" fill="${INK_STRIPE}"/>` : "",
).join("");

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="${INK}"/>
  ${stripes}
  <g fill="none" stroke="#ffffff" stroke-opacity="0.12" stroke-width="5">
    <rect x="40" y="40" width="${W - 80}" height="${H - 80}" rx="8"/>
    <line x1="${W / 2}" y1="40" x2="${W / 2}" y2="${H - 40}"/>
    <circle cx="${W / 2}" cy="${H / 2}" r="110"/>
    <rect x="40" y="${H / 2 - 150}" width="140" height="300"/>
    <rect x="${W - 180}" y="${H / 2 - 150}" width="140" height="300"/>
  </g>
  <!-- アイコン（favicon と同じ、黄緑の地に濃紺の「11」） -->
  <g transform="translate(180 225)">
    <rect width="180" height="180" rx="40" fill="${VOLT}"/>
    <rect x="17" y="17" width="146" height="146" rx="17" fill="none" stroke="${INK}" stroke-opacity="0.35" stroke-width="7"/>
    <line x1="17" y1="90" x2="163" y2="90" stroke="${INK}" stroke-opacity="0.35" stroke-width="7"/>
    <text x="90" y="124" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="96" font-weight="900" fill="${INK}">11</text>
  </g>
  <text x="410" y="300" font-family="${FONT}" font-size="92" font-weight="bold" fill="#ffffff">イレブン会議</text>
  <text x="414" y="368" font-family="${FONT}" font-size="34" fill="${INK_SUB}">プレミアリーグの選手で</text>
  <text x="414" y="416" font-family="${FONT}" font-size="34" fill="${INK_SUB}">ベスト11をドラフトしよう</text>
</svg>`;

const out = new URL("../public/og-image.png", import.meta.url);
await sharp(Buffer.from(svg)).png().toFile(out.pathname.replace(/^\/([A-Za-z]:)/, "$1"));
console.log("public/og-image.png を書き出しました");
