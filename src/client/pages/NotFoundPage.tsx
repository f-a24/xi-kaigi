import { Link } from "react-router";
import { Page } from "../components/ui";

// S8：エラー（ページが存在しない）
export function NotFoundPage() {
  return (
    <Page>
      <h1 className="text-xl font-bold">ページが見つかりません</h1>
      <Link to="/" className="text-emerald-700 underline">
        トップへ戻る（新しくルームを作る）
      </Link>
    </Page>
  );
}
