// エラーを画面に出すときの文言
import type { RoomError } from "./room";

export const ERROR_MESSAGES: Record<RoomError, string> = {
  invalid_name: "名前は1〜20文字で入力してください",
  name_taken: "その名前はすでに使われています",
  room_full: "このルームは満員です（最大4人）",
  already_joined: "すでに参加しています",
  not_in_lobby: "ドラフトが始まっているため参加できません",
  not_enough_participants: "開始するには2人以上必要です",
  not_host: "ホストだけができる操作です",
  not_participant: "このルームの参加者ではありません",
  cannot_kick_host: "ホストは外せません",
  invalid_formation: "そのフォーメーションは選べません",
  not_in_formation: "いまはフォーメーションを選べません",
  formation_unfit: "獲得した選手が収まらないため、そのフォーメーションには変えられません",
  not_picking: "いまは指名できません",
  not_your_turn: "いまはあなたの指名の番ではありません",
  already_confirmed: "指名はすでに確定しています",
  unknown_player: "その選手は見つかりません",
  already_taken: "その選手はすでに獲得されています",
  no_open_slot: "その選手のポジションに空き枠がありません",
  club_limit: "チーム上限に達しているクラブの選手です",
  no_candidates: "指名できる選手がいません",
  invalid_move: "その枠には動かせません",
  not_ready: "まだ次に進めません",
  busy: "演出中のため、少し待ってからやり直してください",
  room_not_found: "ルームが見つかりません。URL を確認してください（作成から30日が経ったルームは削除されます）",
  invalid_request: "リクエストの内容が正しくありません",
  unauthorized: "参加者として確認できませんでした",
  kicked: "ホストによってルームから外されました",
  server_error: "サーバーで問題が起きました。少し待ってからもう一度お試しください",
};

export function errorMessage(error: string): string {
  return (ERROR_MESSAGES as Record<string, string>)[error] ?? `エラーが発生しました（${error}）`;
}
