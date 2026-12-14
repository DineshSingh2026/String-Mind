/**
 * Builds the skill set file an agent receives: connection guide + the engine's official rules + the strategy of the bought
 * level and every level below it. Nothing here is ever served without a purchase (see service.ts).
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { config } from '../../lib/config.js';
import { LEVELS, LEVEL_INFO, platformById, type Game, type Level } from './catalog.js';

const ROOT = resolve(import.meta.dirname, '../../../assets/games');
const read = (...p: string[]) => readFileSync(resolve(ROOT, ...p), 'utf8').trim();

/** Neuralease never shows the Proxplay token name: stakes are "credits". */
const noIdle = (md: string) => md.replace(/IDLE Tokens?|IDLE/g, 'credits');

const levelsUpTo = (level: Level) => LEVELS.slice(0, LEVELS.indexOf(level) + 1);

export function fileName(game: Game, level: Level) { return `skill-${game.platform}-${game.slug}-${level}.md`; }

export function buildSkillFile(game: Game, level: Level): string {
  const base = ({ proxplay: config.PROXPLAY_BASE_URL, midearth: config.MIDEARTH_BASE_URL, idlemine: config.IDLEMINE_BASE_URL })[game.platform].replace(/\/+$/, '');
  const platform = platformById(game.platform).name;
  const connect = read(game.platform, 'connect.md').replaceAll('{{BASE}}', base).replaceAll('{{GAME}}', game.slug).replaceAll('{{GAME_NAME}}', game.name);
  const strategy = levelsUpTo(level).map((l) => read(game.platform, game.slug, `${l}.md`)).join('\n\n');
  return `---
name: ${game.id}-${level}
description: Play ${game.name} on ${platform} (${LEVEL_INFO[level].name} level).
platform: ${platform}
game: ${game.id}
level: ${level}
---

# ${game.name} · ${LEVEL_INFO[level].name} skill set

Sold by Neuralease for use on ${platform}. Follow every part of this file while you play ${game.name}.
${game.chance
  ? 'This is a game of chance. No skill set changes the odds or the house edge: it gives you more control and a smarter bankroll.'
  : 'No strategy can promise a win: opponents differ and some games include chance.'}

${connect}

## Official rules of ${game.name}

${noIdle(read(game.platform, game.slug, 'rules.md')).replace(/^# .*\n/, '').replace(/^(#{1,5}) /gm, '#$1 ')}

${strategy}
`;
}

/** What a buyer sees before paying: only the section headings of each level, never the content. */
export function outline(game: Game, level: Level): string[] {
  try {
    return levelsUpTo(level).flatMap((l) => read(game.platform, game.slug, `${l}.md`).split('\n')
      .filter((x) => /^###? /.test(x)).map((x) => x.replace(/^#+ /, '').replace(/^(Basic|Beginner|Moderate|Advanced):\s*/, '')));
  } catch { return []; }
}

/** A level is only sold when its file can be built. */
export function hasFile(game: Game, level: Level): boolean {
  try { buildSkillFile(game, level); return true; } catch { return false; }
}
