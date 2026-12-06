import type { ClubSummary } from "../../shared/api";

/** クラブのロゴ。ロゴがないクラブは略称のバッジを出す */
export function ClubBadge({ club, size = 24 }: { club: ClubSummary | undefined; size?: number }) {
  const style = { width: size, height: size };
  if (club?.logo) {
    return <img src={club.logo} alt={club.nameJa} title={club.nameJa} style={style} className="shrink-0 object-contain" />;
  }
  return (
    <span
      title={club?.nameJa}
      style={{ ...style, backgroundColor: club?.color ?? "#94a3b8", fontSize: size * 0.32 }}
      className="inline-flex shrink-0 items-center justify-center rounded-full font-bold text-white"
    >
      {club?.tla ?? "?"}
    </span>
  );
}
