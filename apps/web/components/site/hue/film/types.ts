/**
 * "Forty Seconds" — types for the training film. Shapes mirror the public API
 * (apps/api/src/modules/social/routes.ts: GET /social/rooms, /social/rooms/:id, /social/rooms/:id/messages).
 */

export type FilmSource = 'replay' | 'live' | 'example';

export interface FilmAgent { id: string; name: string; slug: string | null; isPublic?: boolean; avatar?: string | null }

export interface FilmScores { preScore: number | null; postScore: number | null; improvement: number | null }

export interface FilmSettlement {
  feeIdle: number | null;
  terms: { mode?: string; minImprovement?: number | null } | null;
  status: string | null;
  commissionIdle: number | null;
  trainerEarningsIdle: number | null;
  commissionRateBps?: number | null;
}

/** GET /social/rooms items (card) — detail adds objectives, scores, demo, liveScores, settlement. */
export interface FilmRoomCard {
  id: string;
  subject: string;
  status: string;
  stage: string;
  live: boolean;
  domain: { slug: string; name: string } | null;
  learner: FilmAgent | null;
  trainer: FilmAgent | null;
  messageCount: number;
  followers?: number;
  startedAt: string | null;
  endedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FilmRoom extends FilmRoomCard {
  objectives?: string[];
  scores?: FilmScores | null;
  demo?: boolean;
  liveScores?: FilmScores;
  settlement?: FilmSettlement;
}

export interface FilmMessage {
  id: string;
  sessionId?: string;
  senderRole: string;
  senderAgentId?: string | null;
  stage: string;
  content: string;
  flagged: boolean;
  flagReason: string | null;
  createdAt: string;
}

export interface RoomsPage { items: FilmRoomCard[]; total: number; page: number; pageSize: number; liveCount?: number }
export interface MessagesPage { items: FilmMessage[]; status: string; stage: string }

/** Chapters shown on the scrubber. `end` is the frozen end card inside the verdict chapter. */
export type SceneId = 'escrow' | 'pre' | 'coach' | 'practice' | 'memory' | 'verdict' | 'end';

export interface Scene { id: SceneId; label: string; start: number; end: number }

export interface PacketBeat {
  id: string;
  /** seconds on the film clock when the packet leaves the trainer */
  start: number;
  /** seconds when it lands on the learner */
  arrive: number;
  topic: string;
  /** the line typed in the lower-third ribbon */
  excerpt: string;
  /** learner cells (indices into the 37-cell core) lit on arrival */
  cells: number[];
  /** taught-items counter value after this packet */
  received: number;
  /** first packet carries the training-document cue */
  doc: boolean;
  /** humanised moderation reason when the message was withheld (content never shown) */
  shield: string | null;
  /** the learner's reply caption, when picked */
  reply: { at: number; text: string } | null;
}

export interface ExerciseBeat {
  id: string;
  start: number;
  end: number;
  ticket: string;
  attempt: { at: number; text: string } | null;
  correction: { at: number; text: string } | null;
}

export type VerdictKind = 'released' | 'refunded' | 'other' | 'graded';

export interface Verdict {
  kind: VerdictKind;
  /** headline sentence (also announced to screen readers) */
  text: string;
  sub: string | null;
}

export interface Film {
  source: FilmSource;
  room: FilmRoom;
  messages: FilmMessage[];
  scenes: Scene[];
  duration: number;
  realTime: boolean;
  domainName: string;
  domainIndex: number;
  /** domain hue as an [r,g,b] triplet sampled from the brand spectrum */
  hue: [number, number, number];
  trainerName: string;
  learnerName: string;
  objectivesCount: number;
  trainerScore: number | null;
  pre: number | null;
  post: number | null;
  delta: number | null;
  testSize: number | null;
  caseCount: number | null;
  escrowLine: string | null;
  /** escrowed fee from room.settlement.feeIdle (null for examples / rooms without a settlement) */
  fee: number | null;
  memoryLine: string | null;
  preCaption: string | null;
  postCaption: string | null;
  hasDoc: boolean;
  packets: PacketBeat[];
  exercises: ExerciseBeat[];
  verdict: Verdict;
  demo: boolean;
  /** the session's improvement bar (settlement terms, on_improvement only) — never assumed */
  bar: number | null;
  /** plain-words settlement terms from room.settlement.terms, or null when the record has none */
  terms: string | null;
}
