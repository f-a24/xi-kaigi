// `import { exports } from "cloudflare:workers"` の型付けのため、メインモジュールを宣言する
// （wrangler types が自動生成しないため手で書いている）
declare namespace Cloudflare {
  interface GlobalProps {
    mainModule: typeof import("./index");
  }
}
