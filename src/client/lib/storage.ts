// localStorage に保存する情報（F2：参加者 ID と本人確認用の token）
import type { MembershipResponse } from "../../shared/room";

const membershipKey = (roomId: string) => `xi-kaigi:room:${roomId}`;
const NAME_KEY = "xi-kaigi:name";

export function loadMembership(roomId: string): MembershipResponse | null {
  try {
    const raw = localStorage.getItem(membershipKey(roomId));
    const data = raw ? (JSON.parse(raw) as Partial<MembershipResponse>) : null;
    if (data?.roomId === roomId && typeof data.participantId === "string" && typeof data.token === "string") {
      return data as MembershipResponse;
    }
  } catch {
    // 壊れたデータは無視する
  }
  return null;
}

export function saveMembership(membership: MembershipResponse): void {
  localStorage.setItem(membershipKey(membership.roomId), JSON.stringify(membership));
}

export function clearMembership(roomId: string): void {
  localStorage.removeItem(membershipKey(roomId));
}

/** 前回入力した名前（入力欄の初期値に使う） */
export function loadLastName(): string {
  return localStorage.getItem(NAME_KEY) ?? "";
}

export function saveLastName(name: string): void {
  localStorage.setItem(NAME_KEY, name);
}
