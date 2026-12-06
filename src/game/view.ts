// 参加者ごとに配信する状態（SPEC §3.2・§7.1）
// 他の参加者の伏せた指名は、公開されるまで含めない
import type { FormationId } from "./formations";
import type { Acquisition, GameState, Phase, Reveal, RoomSettings } from "./types";

export type ParticipantView = {
  id: string;
  name: string;
  isHost: boolean;
  /** WebSocket でつながっているか */
  connected: boolean;
  formation: FormationId | null;
  /** いまの指名フェーズで指名を確定したか（誰を指名したかは含めない） */
  confirmed: boolean;
};

export type RoomView = {
  phase: Phase;
  settings: RoomSettings;
  hostId: string;
  /** この状態を受け取る参加者の ID */
  meId: string;
  participants: ParticipantView[];
  round: number;
  pickerIds: string[];
  /** 自分が確定した伏せ指名（未確定なら null） */
  myPick: string | null;
  acquisitions: Acquisition[];
  reveal: Reveal | null;
  createdAt: string;
};

export function viewFor(state: GameState, meId: string, connectedIds: ReadonlySet<string>): RoomView {
  return {
    phase: state.phase,
    settings: state.settings,
    hostId: state.hostId,
    meId,
    participants: state.participants.map((p) => ({
      id: p.id,
      name: p.name,
      isHost: p.id === state.hostId,
      connected: connectedIds.has(p.id),
      formation: p.formation,
      confirmed: state.pendingPicks[p.id] !== undefined,
    })),
    round: state.round,
    pickerIds: state.pickerIds,
    myPick: state.pendingPicks[meId] ?? null,
    acquisitions: state.acquisitions,
    reveal: state.reveal,
    createdAt: state.createdAt,
  };
}
