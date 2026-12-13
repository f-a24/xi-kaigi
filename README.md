# イレブン会議（xi-kaigi）

![イレブン会議：プレミアリーグの選手でベスト11をドラフトしよう](public/og-image.png)

友達どうし（2〜4人）でプレミアリーグの選手をドラフトして、自分のベスト11を作る Web アプリです。
指名はみんな同時に伏せて行い、同じ選手を指名したらルーレットで抽選します。

<p>
  <img src="docs/images/draft.jpg" width="260" alt="ドラフト画面：自分のピッチと、指名する選手の一覧">
  <img src="docs/images/lottery.jpg" width="260" alt="抽選：同じ選手を指名した2人のルーレット">
  <img src="docs/images/results.jpg" width="260" alt="ドラフト結果：全員の11人をピッチで見比べる">
</p>

- 仕様：[docs/SPEC.md](docs/SPEC.md)
- 技術スタック：Cloudflare Workers（Hono）／Durable Objects（WebSocket Hibernation・SQLite）／D1／React + Vite + Tailwind CSS

## 遊び方

1. トップでルームを作り、表示された URL を友達に送る
2. 全員がそろったらホストが開始し、各自がフォーメーションを選ぶ
3. 全11ラウンド、毎ラウンド全員が伏せて1人ずつ指名する。かぶったら抽選、負けた人は同じラウンドで指名し直す
4. 終わったら全員の11人を見比べ、自分の11人を画像にして保存・シェアする

## 開発

Node.js 22.18 以上（`.ts` のスクリプトをそのまま実行するため）が必要です。

```sh
npm install
npm run db:migrate:local   # ローカルの D1 にテーブルを作る
npm run db:seed:local      # data/ の選手・クラブを反映する
npm run dev                # http://localhost:5173
```

ローカルで2人ぶん試すときは、`http://localhost:5173` と `http://guest.localhost:5173` を別のタブで開きます（保存領域が分かれるので、別の参加者として動きます）。

### よく使うコマンド

| コマンド | 内容 |
|---|---|
| `npm test` | テスト（ゲームのロジック・API・WebSocket） |
| `npm run typecheck` | 型チェック |
| `npm run build` | 本番用にビルド |
| `npm run fetch-players` | 英語版 Wikipedia から選手データを取り直す（移籍期間のあと。SPEC §6.3） |
| `npm run fetch-positions` | 選手記事のプロフィール欄から経験ポジションを取り直す（fetch-players のあとに実行） |
| `npm run fetch-logos` | クラブロゴを TheSportsDB から取り直す |
| `npm run make-og-image` | URL のプレビュー画像（`public/og-image.png`）を作り直す |
| `npm run cf-typegen` | `wrangler.jsonc` を変えたあとに型を作り直す |

## デプロイ

最初に一度 `npx wrangler login` で Cloudflare にログインしてから、次を実行します。

```sh
npm run deploy   # ビルド → デプロイ → D1 のマイグレーション → 選手データの反映
```

## ディレクトリ

| パス | 内容 |
|---|---|
| `src/game/` | ドラフトのルール（純粋関数。サーバーとクライアントで共有） |
| `src/worker/` | Worker の API と、ルームの Durable Object |
| `src/client/` | 画面（React） |
| `src/shared/` | クライアントと Worker で共有する型・定数 |
| `data/` | 選手・クラブのデータ（D1 に反映する元） |
| `scripts/` | 選手データ・ロゴの取得、D1 への反映 |
| `migrations/` | D1 のマイグレーション |
| `test/` | テスト |

## データの出典

- 選手データ：[Wikipedia](https://en.wikipedia.org/)（[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/deed.ja)）
- クラブロゴ：[TheSportsDB](https://www.thesportsdb.com/)
