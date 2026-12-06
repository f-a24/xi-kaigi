// 自分の11人を画像にする（F11）。DOM を写すのではなく Canvas に直接描く
// （ライブラリを増やさずに済み、端末によって崩れることもないため）
import { formationSlots, type Acquisition, type FormationId } from "../../game";
import type { ClubSummary } from "../../shared/api";
import { pitchRows } from "../components/Pitch";
import type { Players } from "../hooks/usePlayers";

export type Team = { name: string; formation: FormationId; acquisitions: Acquisition[] };

/** SNS で見やすい縦長（4:5） */
const WIDTH = 1080;
const HEIGHT = 1350;
const PITCH = { left: 60, top: 250, right: 1020, bottom: 1200 };
const FONT = `"Hiragino Sans", "Hiragino Kaku Gothic ProN", "Noto Sans JP", "Yu Gothic", Meiryo, sans-serif`;
const CREDIT = "選手データ：Wikipedia（CC BY-SA 4.0）／クラブロゴ：TheSportsDB";

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    // ロゴが読めなくても、略称のバッジで代わりに描く
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/** 幅に収まるまで文字を小さくして描く */
function fillFittedText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth: number, size: number, weight = 700) {
  let px = size;
  do {
    ctx.font = `${weight} ${px}px ${FONT}`;
    if (ctx.measureText(text).width <= maxWidth) break;
    px -= 1;
  } while (px > 12);
  ctx.fillText(text, x, y, maxWidth);
}

function drawPitch(ctx: CanvasRenderingContext2D) {
  const { left, top, right, bottom } = PITCH;
  const w = right - left;
  const h = bottom - top;
  // 芝のしま模様
  for (let i = 0; i < 10; i++) {
    ctx.fillStyle = i % 2 === 0 ? "#059669" : "#047857";
    ctx.fillRect(left, top + (h / 10) * i, w, h / 10 + 1);
  }
  ctx.strokeStyle = "rgba(255,255,255,0.35)";
  ctx.lineWidth = 4;
  ctx.strokeRect(left, top, w, h);
  // センターライン・センターサークル
  ctx.beginPath();
  ctx.moveTo(left, top + h / 2);
  ctx.lineTo(right, top + h / 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(left + w / 2, top + h / 2, 90, 0, Math.PI * 2);
  ctx.stroke();
  // ペナルティエリア（上下）
  ctx.strokeRect(left + w * 0.22, top, w * 0.56, h * 0.14);
  ctx.strokeRect(left + w * 0.22, bottom - h * 0.14, w * 0.56, h * 0.14);
}

function drawBadge(ctx: CanvasRenderingContext2D, club: ClubSummary | undefined, logo: HTMLImageElement | null, x: number, y: number, r: number) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = logo ? "#ffffff" : (club?.color ?? "#94a3b8");
  ctx.shadowColor = "rgba(0,0,0,0.3)";
  ctx.shadowBlur = 12;
  ctx.fill();
  ctx.restore();
  if (logo) {
    const size = r * 1.4;
    const scale = Math.min(size / logo.naturalWidth, size / logo.naturalHeight);
    const w = logo.naturalWidth * scale;
    const h = logo.naturalHeight * scale;
    ctx.drawImage(logo, x - w / 2, y - h / 2, w, h);
  } else {
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `700 ${r * 0.6}px ${FONT}`;
    ctx.fillText(club?.tla ?? "?", x, y);
  }
}

/** チームの画像（PNG）を作る */
export async function renderTeamImage(team: Team, players: Players): Promise<Blob> {
  await document.fonts?.ready;
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas が使えません");

  // ロゴを先にまとめて読み込む
  const bySlot = new Map(team.acquisitions.map((a) => [a.slot, players.player(a.playerId)]));
  const clubIds = new Set([...bySlot.values()].flatMap((p) => (p ? [p.clubId] : [])));
  const logos = new Map<string, HTMLImageElement | null>();
  await Promise.all(
    [...clubIds].map(async (id) => {
      const src = players.club(id)?.logo;
      logos.set(id, src ? await loadImage(src) : null);
    }),
  );

  // 背景と見出し
  const bg = ctx.createLinearGradient(0, 0, 0, HEIGHT);
  bg.addColorStop(0, "#0f172a");
  bg.addColorStop(1, "#064e3b");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#6ee7b7";
  ctx.font = `700 36px ${FONT}`;
  ctx.fillText("イレブン会議", PITCH.left, 100);
  ctx.fillStyle = "#ffffff";
  fillFittedText(ctx, `${team.name} のベスト11`, PITCH.left, 180, WIDTH - PITCH.left * 2 - 220, 64, 800);
  ctx.textAlign = "right";
  ctx.fillStyle = "#a7f3d0";
  ctx.font = `700 52px ${FONT}`;
  ctx.fillText(team.formation, PITCH.right, 180);

  drawPitch(ctx);

  // 選手（前線が上、GK が下）
  const positions = formationSlots(team.formation);
  const rows = pitchRows(team.formation);
  const rowHeight = (PITCH.bottom - PITCH.top) / rows.length;
  rows.forEach((row, r) => {
    const y = PITCH.top + rowHeight * (r + 0.5) - 20;
    const colWidth = (PITCH.right - PITCH.left) / row.length;
    row.forEach((slot, c) => {
      const x = PITCH.left + colWidth * (c + 0.5);
      const player = bySlot.get(slot);
      const maxText = Math.min(colWidth - 12, 220);
      if (!player) {
        ctx.strokeStyle = "rgba(255,255,255,0.7)";
        ctx.setLineDash([8, 8]);
        ctx.beginPath();
        ctx.arc(x, y, 44, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = "rgba(255,255,255,0.8)";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = `700 28px ${FONT}`;
        ctx.fillText(positions[slot] ?? "", x, y);
        return;
      }
      drawBadge(ctx, players.club(player.clubId), logos.get(player.clubId) ?? null, x, y, 48);
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      ctx.shadowColor = "rgba(0,0,0,0.6)";
      ctx.shadowBlur = 6;
      ctx.fillStyle = "#ffffff";
      fillFittedText(ctx, player.nameJa, x, y + 90, maxText, 30);
      ctx.fillStyle = "rgba(255,255,255,0.75)";
      fillFittedText(ctx, player.name, x, y + 122, maxText, 20, 500);
      ctx.shadowBlur = 0;
    });
  });

  // 出典（SPEC §6.3：画像にも小さく入れる）
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "rgba(255,255,255,0.6)";
  ctx.font = `500 22px ${FONT}`;
  ctx.fillText(CREDIT, WIDTH / 2, HEIGHT - 70);
  ctx.fillText(new Date().toLocaleDateString("ja-JP"), WIDTH / 2, HEIGHT - 38);

  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("画像を作れませんでした"))), "image/png"),
  );
}

/** 画像をファイルとして保存する */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Web Share API でファイルをシェアできる環境か */
export function canShareFile(file: File): boolean {
  return typeof navigator.canShare === "function" && navigator.canShare({ files: [file] });
}
