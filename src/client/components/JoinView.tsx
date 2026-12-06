import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router";
import { normalizeName } from "../../game";
import type { MembershipResponse, RoomSummary } from "../../shared/room";
import { api } from "../lib/api";
import { loadLastName, saveLastName, saveMembership } from "../lib/storage";
import { NameField } from "./NameField";
import { Button, clubLimitLabel, Credits, ErrorText, Page } from "./ui";

// S2：参加（F2）。参加できないときは S8 のエラーを出す
export function JoinView({ roomId, onJoined }: { roomId: string; onJoined: (m: MembershipResponse) => void }) {
  const [summary, setSummary] = useState<RoomSummary | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [name, setName] = useState(loadLastName);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void api.getRoom(roomId).then((result) => {
      if (cancelled) return;
      if (result.ok) setSummary(result.value);
      else setLoadError(result.error);
    });
    return () => {
      cancelled = true;
    };
  }, [roomId]);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    const result = await api.joinRoom(roomId, name);
    setSubmitting(false);
    if (!result.ok) return setError(result.error);
    saveLastName(name.trim());
    saveMembership(result.value);
    onJoined(result.value);
  };

  if (loadError) return <RoomError error={loadError} />;
  if (!summary) return <Page>読み込み中…</Page>;
  if (!summary.joinable) return <RoomError error={summary.phase === "lobby" ? "room_full" : "not_in_lobby"} />;

  return (
    <Page>
      <header>
        <p className="text-sm text-slate-500">イレブン会議</p>
        <h1 className="text-2xl font-bold">{summary.hostName} さんのルームに参加</h1>
      </header>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-xl bg-white p-4 text-sm shadow-sm">
        <dt className="text-slate-500">参加者</dt>
        <dd>{summary.participantNames.join("、")}</dd>
        <dt className="text-slate-500">チーム上限</dt>
        <dd>{clubLimitLabel(summary.settings.clubLimit)}</dd>
      </dl>
      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        <NameField value={name} onChange={setName} />
        <ErrorText error={error} />
        <Button type="submit" disabled={submitting || normalizeName(name) === null}>
          {submitting ? "参加中…" : "参加する"}
        </Button>
      </form>
      <Credits />
    </Page>
  );
}

/** S8：ルームに入れないときのエラー */
export function RoomError({ error }: { error: string }) {
  return (
    <Page>
      <h1 className="text-xl font-bold">ルームに入れません</h1>
      <ErrorText error={error} />
      <Link to="/" className="text-emerald-700 underline">
        トップへ戻る（新しくルームを作る）
      </Link>
    </Page>
  );
}
