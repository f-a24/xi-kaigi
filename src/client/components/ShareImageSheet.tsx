// 自分の11人の画像のプレビューと、保存・シェア（F11）
import { useEffect, useId, useState } from "react";
import type { Players } from "../hooks/usePlayers";
import { canShareFile, downloadBlob, renderTeamImage, type Team } from "../lib/teamImage";
import { Button, Dialog } from "./ui";

const FILENAME = "xi-kaigi.png";

export function ShareImageSheet({ team, players, onClose }: { team: Team; players: Players; onClose: () => void }) {
  const [image, setImage] = useState<{ blob: Blob; url: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const titleId = useId();

  useEffect(() => {
    let url: string | null = null;
    let cancelled = false;
    renderTeamImage(team, players)
      .then((blob) => {
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        setImage({ blob, url });
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
    // team は開くたびに作り直されるので、開いている間は最初の内容で描く
  }, [players]);

  const file = image ? new File([image.blob], FILENAME, { type: "image/png" }) : null;
  const shareable = file !== null && canShareFile(file);

  const share = async () => {
    if (!file) return;
    try {
      await navigator.share({ files: [file], title: "イレブン会議", text: `${team.name} のベスト11（${team.formation}）` });
    } catch {
      // シェアの画面を閉じただけのときも例外になるので、何もしない
    }
  };

  return (
    <Dialog
      onClose={onClose}
      labelledBy={titleId}
      className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-2xl bg-white p-4 text-slate-900 shadow-xl backdrop:bg-slate-900/80"
    >
      <div className="flex flex-col gap-3">
        <h2 id={titleId} className="font-bold">
          画像で保存・シェア
        </h2>
        <div className="flex aspect-[4/5] items-center justify-center overflow-hidden rounded-lg bg-slate-100">
          {image ? (
            <img src={image.url} alt={`${team.name} のベスト11`} className="h-full w-full object-contain" />
          ) : (
            <span className="text-sm text-slate-500">{failed ? "画像を作れませんでした" : "画像を作っています…"}</span>
          )}
        </div>
        {shareable && (
          <Button onClick={share} disabled={!image}>
            シェアする
          </Button>
        )}
        <Button variant={shareable ? "secondary" : "primary"} onClick={() => image && downloadBlob(image.blob, FILENAME)} disabled={!image}>
          画像を保存
        </Button>
        <p className="text-center text-xs text-slate-500">保存できないときは、画像を長押しして保存してください</p>
        <form method="dialog" className="flex flex-col">
          <button className="py-1 text-sm text-slate-500">閉じる</button>
        </form>
      </div>
    </Dialog>
  );
}
