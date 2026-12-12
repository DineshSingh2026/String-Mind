/** Server-side: the public game price list. null when the API is unreachable (never a made-up price). */
import { serverGet } from '../site/hue/film/serverSeed';
import type { Game, GameList } from './model';

export const getGames = async () => { const d = await serverGet<GameList>('/public/games'); return d?.platforms ? d : null; };
export type GameDetail = Game & { outline: { level: Game['levels'][number]['level']; topics: string[] }[] };
export const getGame = (id: string) => serverGet<GameDetail>(`/public/games/${encodeURIComponent(id)}`);
