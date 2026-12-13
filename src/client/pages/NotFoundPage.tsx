import { Link } from "react-router";
import { Masthead, Page } from "../components/ui";

// S8：エラー（ページが存在しない）
export function NotFoundPage() {
  return (
    <Page>
      <Masthead title="ページが見つかりません" />
      <Link to="/" className="text-white underline">
        トップへ戻る（新しくルームを作る）
      </Link>
    </Page>
  );
}
