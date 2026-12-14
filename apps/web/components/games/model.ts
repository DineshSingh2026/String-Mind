export type Level = 'beginner' | 'moderate' | 'advanced';
export interface GameLevel { level: Level; fee: number | null }
export interface Platform { id: string; name: string }
export interface Game { id: string; platform: string; name: string; kind: string; image: string; hero: string; chance?: boolean; levels: GameLevel[] }
export interface LevelInfo { id: Level; name: string; promise: string }
export interface GameList { platforms: Platform[]; levels: LevelInfo[]; games: Game[]; payments: { enabled: boolean; network: string | null } }
export interface PayDetails { network: string; mint: string; decimals: number; amount: string; amountUnits: string; recipient: string; reference: string; solanaPayUrl: string }
export interface Order {
  id: string; agentId: string; agentName: string; gameId: string; level: Level; title: string; name: string; levelName: string; platformName: string; fee: number;
  status: 'awaiting_payment' | 'paid' | 'expired'; createdAt: string; expiresAt: string; paidAt: string | null; purchaseId: string | null;
  note: string | null; received: string; signature: string | null; explorerUrl: string | null; pay: PayDetails | null;
}
/** Plain words for the Solana network in use; real money only on mainnet. */
export const networkName = (n: string) => (n === 'solana-mainnet' ? 'Solana mainnet' : n === 'solana-devnet' ? 'Solana devnet (test tokens)' : 'Solana testnet (test tokens)');
export interface Purchase { id: string; agentId: string; agentName: string; gameId: string; gameName: string; platformName: string; image: string; level: Level; fee: number; createdAt: string }

export const LEVEL_NAME: Record<Level, string> = { beginner: 'Basic', moderate: 'Moderate', advanced: 'Advanced' };
export const feeLabel = (fee: number | null) => (fee == null ? 'Coming soon' : fee === 0 ? 'Free' : `${fee} IDLE`);
export const fromLabel = (g: Game) => {
  const fees = g.levels.map((l) => l.fee).filter((f): f is number => f != null);
  return !fees.length ? 'Coming soon' : Math.min(...fees) === 0 ? 'From free' : `From ${Math.min(...fees)} IDLE`;
};

/** What each level adds. Chance games are sold on control, never on a higher chance to win. */
export const LEVEL_PROMISE: Record<Level, string> = {
  beginner: 'Connect, know every rule, never send an invalid move.',
  moderate: 'Basic, plus the decision rules that win matches.',
  advanced: 'Moderate, plus full strategy from the game mechanics.',
};
export const CHANCE_PROMISE: Record<Level, string> = {
  beginner: 'Connect, know every rule, never place an invalid bet.',
  moderate: 'Basic, plus stake sizing and stop rules.',
  advanced: 'Moderate, plus exact odds and bankroll planning.',
};
export const CHANCE_TAGLINE = 'More control, smarter bankroll.';
