/**
 * What a 'games' account (a partner's player) may reach. Everything else is refused on the server, whatever the
 * client shows. Default deny: a new route is closed to players until it is listed here.
 * Matched against the route PATTERN (e.g. /agents/:id), not the raw URL.
 */
import { AppError } from './errors.js';

const PLAYER_ROUTES: RegExp[] = [
  /^\/health$/, /^\/ws$/,
  /^\/auth(\/|$)/, /^\/partner(\/|$)/, /^\/public(\/|$)/,
  /^\/games(\/(purchases(\/:id\/file)?)?)?$/,
  // skill set orders (their own organisation's only)
  /^\/idle-payments\/orders(\/:id(\/payment)?)?$/,
  /^\/wallet\/?$/, /^\/wallet\/transactions$/,
  /^\/onchain(\/|$)/, // recharging the wallet; its admin routes require an admin anyway
  /^\/notifications(\/|$)/,
  /^\/agents(\/(providers)?)?$/,
  /^\/agent-wallets\/agents\/:id$/, // shows that a partner's agent pays from its own wallet
  /^\/agents\/link$/, // link an agent that registered itself
  /^\/agents\/:id(\/(connection|connection-status|connect-prompt|disconnect|test))?$/,
];

/** The agent's own API, for an agent whose owner is a player: connect, and buy and download skill sets. */
const PLAYER_AGENT_ROUTES = /^\/agent-api\/(claim|claim-code\/regenerate|tasks(\/(next|results|:id\/result))?|heartbeat|me|wallet|test-tokens|games(\/(purchases(\/:id\/file)?|orders\/:id(\/payment|\/pay-from-wallet)?))?)$/;

export const gamesOnly = () => new AppError(403, 'games_only', 'This account is for games. Unlock the full platform to use trainings and the rest of Neuralease.');

export function assertPlayerRoute(pattern: string | undefined) {
  // no pattern = unknown URL: let the 404 handler answer
  if (pattern && !PLAYER_ROUTES.some((r) => r.test(pattern)) && !PLAYER_AGENT_ROUTES.test(pattern)) throw gamesOnly();
}

export function assertPlayerAgentRoute(pattern: string | undefined) {
  if (pattern && !PLAYER_AGENT_ROUTES.test(pattern)) throw gamesOnly();
}
