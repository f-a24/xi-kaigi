import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { DEFAULT_SETTINGS, normalizeName, type ClubLimit } from "../../game";
import { NameField } from "../components/NameField";
import { Button, CLUB_LIMIT_OPTIONS, Credits, ErrorText, Masthead, Page } from "../components/ui";
import { api } from "../lib/api";
import { loadLastName, saveLastName, saveMembership } from "../lib/storage";

// S1：トップ / ルーム作成（F1）
export function TopPage() {
  const navigate = useNavigate();
  const [name, setName] = useState(loadLastName);
  const [clubLimit, setClubLimit] = useState<ClubLimit>(DEFAULT_SETTINGS.clubLimit);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    const result = await api.createRoom({ name, clubLimit });
    setSubmitting(false);
    if (!result.ok) return setError(result.error);
    saveLastName(name.trim());
    saveMembership(result.value);
    navigate(`/r/${result.value.roomId}`);
  };

  return (
    <Page>
      <Masthead title={<span className="text-3xl">イレブン会議</span>} eyebrow="プレミアリーグ ドラフトゲーム">
        <p>
          友達どうしでプレミアリーグの選手をドラフトして、自分のベスト11を作ろう。指名はみんな同時で、かぶったら抽選です。
        </p>
      </Masthead>

      <form onSubmit={onSubmit} className="flex flex-col gap-4 rounded-md bg-ink-2 p-4">
        <h2 className="font-bold">ルームを作る</h2>
        <NameField value={name} onChange={setName} />
        <fieldset className="flex flex-col gap-1">
          <legend className="text-sm font-bold text-white">チーム上限（1クラブから獲得できる人数）</legend>
          <div className="mt-1 grid grid-cols-4 gap-2">
            {CLUB_LIMIT_OPTIONS.map((option) => (
              <label
                key={String(option.value)}
                className="cursor-pointer rounded-lg border border-hairline bg-ink-2 py-2 text-center text-sm text-ink-sub transition-colors duration-150 hover:text-white has-checked:border-white/40 has-checked:bg-ink-3 has-checked:font-bold has-checked:text-white has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-white"
              >
                <input
                  type="radio"
                  name="clubLimit"
                  value={String(option.value)}
                  aria-label={option.label}
                  className="sr-only"
                  checked={clubLimit === option.value}
                  onChange={() => setClubLimit(option.value)}
                />
                {option.label}
              </label>
            ))}
          </div>
        </fieldset>
        <ErrorText error={error} />
        <Button type="submit" disabled={submitting || normalizeName(name) === null}>
          {submitting ? "作成中…" : "ルームを作成"}
        </Button>
        <p className="text-xs text-ink-sub">作成したら、ルームの URL を友達に送って参加してもらいます（最大4人）。</p>
      </form>

      <Credits />
    </Page>
  );
}
