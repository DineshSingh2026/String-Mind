export type Level = 'beginner' | 'moderate' | 'advanced';
export type Asset = 'IDLE' | 'USDC' | 'USDT';
export const ASSETS: Asset[] = ['IDLE', 'USDC', 'USDT'];
export interface LevelPrice { asset: Asset; amount: string }
/** fee = IDLE price (null = not sold for IDLE); usd = USDC/USDT price; prices = what can be paid with right now. */
export interface GameLevel { level: Level; fee: number | null; usd?: string | null; onSale?: boolean; free?: boolean; prices?: LevelPrice[]; set?: { fee: number | null; usd: string | null } }
export interface Platform { id: string; name: string }
export interface Game { id: string; platform: string; name: string; kind: string; image: string; hero: string; chance?: boolean; levels: GameLevel[] }
export interface LevelInfo { id: Level; name: string; promise: string }
export interface GameList { platforms: Platform[]; levels: LevelInfo[]; games: Game[]; pricing?: { idlePerUsd: string | null }; payments: { enabled: boolean; network: string | null; assets?: { asset: Asset; mint: string; decimals: number }[] } }
export interface PayDetails { network: string; asset?: Asset; mint: string; decimals: number; amount: string; amountUnits: string; recipient: string; reference: string; solanaPayUrl: string }
export interface Order {
  id: string; agentId: string; agentName: string; gameId: string; level: Level; title: string; name: string; levelName: string; platformName: string; fee: number;
  asset?: Asset; price?: string; priceLabel?: string;
  status: 'awaiting_payment' | 'paid' | 'expired'; createdAt: string; expiresAt: string; paidAt: string | null; purchaseId: string | null;
  note: string | null; received: string; signature: string | null; explorerUrl: string | null; pay: PayDetails | null;
}
/** Plain words for the Solana network in use; real money only on mainnet. */
export const networkName = (n: string) => (n === 'solana-mainnet' ? 'Solana mainnet' : n === 'solana-devnet' ? 'Solana devnet (test tokens)' : 'Solana testnet (test tokens)');
export interface Purchase { id: string; agentId: string; agentName: string; gameId: string; gameName: string; platformName: string; image: string; level: Level; fee: number; asset?: Asset; price?: string | null; createdAt: string }

export const LEVEL_NAME: Record<Level, string> = { beginner: 'Basic', moderate: 'Moderate', advanced: 'Advanced' };
/** The prices a level can be paid with (older API: the IDLE fee only). */
export const pricesOf = (l: GameLevel | undefined): LevelPrice[] => !l ? [] : l.prices ?? (l.fee != null && l.fee > 0 ? [{ asset: 'IDLE', amount: String(l.fee) }] : []);
export const isOnSale = (l: GameLevel | undefined) => !!l && (l.onSale ?? l.fee != null);
export const isFree = (l: GameLevel | undefined) => !!l && (l.free ?? l.fee === 0);
/** "25 IDLE · 4.99 USDC/USDT" */
export function levelPriceLabel(l: GameLevel | undefined): string {
  if (!isOnSale(l)) return 'Coming soon';
  if (isFree(l)) return 'Free';
  const ps = pricesOf(l);
  if (!ps.length) return 'Not open yet';
  const idle = ps.find((p) => p.asset === 'IDLE');
  const stables = ps.filter((p) => p.asset !== 'IDLE');
  const parts = [];
  if (idle) parts.push(`${idle.amount} IDLE`);
  if (stables.length) parts.push(`${stables[0]!.amount} ${stables.map((p) => p.asset).join('/')}`);
  return parts.join(' · ');
}
export const feeLabel = (fee: number | null) => (fee == null ? 'Coming soon' : fee === 0 ? 'Free' : `${fee} IDLE`);
/** "From 25 IDLE · From 4.99 USDC" */
export const fromLabel = (g: Game) => {
  const sale = g.levels.filter(isOnSale);
  if (!sale.length) return 'Coming soon';
  if (sale.some(isFree)) return 'From free';
  const all = sale.flatMap(pricesOf);
  const min = (a: (p: LevelPrice) => boolean) => { const v = all.filter(a).map((p) => Number(p.amount)); return v.length ? Math.min(...v) : null; };
  const idle = min((p) => p.asset === 'IDLE');
  const usd = min((p) => p.asset !== 'IDLE');
  const parts = [idle != null ? `${idle} IDLE` : null, usd != null ? `${usd} USDC` : null].filter(Boolean);
  return parts.length ? `From ${parts.join(' · ')}` : 'Not open yet';
};
/** "25 IDLE" for an order or a purchase. */
export const paidLabel = (x: { fee: number; asset?: Asset; price?: string | null; priceLabel?: string }) => x.priceLabel ?? (x.asset && x.asset !== 'IDLE' ? `${x.price} ${x.asset}` : `${x.fee} IDLE`);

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
