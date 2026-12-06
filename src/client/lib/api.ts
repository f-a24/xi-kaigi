// ルームの HTTP API の呼び出し
import type { PlayersResponse } from "../../shared/api";
import type {
  CreateRoomRequest,
  ErrorResponse,
  MembershipResponse,
  RoomError,
  RoomSummary,
} from "../../shared/room";

export type ApiResult<T> = { ok: true; value: T } | { ok: false; error: RoomError | "network" };

async function request<T>(url: string, init?: RequestInit): Promise<ApiResult<T>> {
  try {
    const res = await fetch(url, init);
    const body = (await res.json().catch(() => null)) as T | ErrorResponse | null;
    if (res.ok && body) return { ok: true, value: body as T };
    return { ok: false, error: (body as ErrorResponse | null)?.error ?? "invalid_request" };
  } catch {
    return { ok: false, error: "network" };
  }
}

function postJson<T>(url: string, body: unknown) {
  return request<T>(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export const api = {
  createRoom: (req: CreateRoomRequest) => postJson<MembershipResponse>("/api/rooms", req),
  getRoom: (roomId: string) => request<RoomSummary>(`/api/rooms/${roomId}`),
  joinRoom: (roomId: string, name: string) => postJson<MembershipResponse>(`/api/rooms/${roomId}/join`, { name }),
  /** ドラフト開始時に保存した選手・クラブ一覧 */
  getPlayers: (roomId: string) => request<PlayersResponse>(`/api/rooms/${roomId}/players`),
};
