/**
 * The platforms and games sold under Courses → Games. `id` is unique across platforms (what prices and purchases store);
 * `slug` is the game's id on its own platform. Files live in assets/games/<platform>/<slug>/.
 */
export const PLATFORMS = [{ id: 'proxplay', name: 'Proxplay.ai' }, { id: 'midearth', name: 'MIDEARTH.ai' }, { id: 'idlemine', name: 'IdleMine.io' }] as const;
export type PlatformId = (typeof PLATFORMS)[number]['id'];
export const platformById = (id: PlatformId) => PLATFORMS.find((p) => p.id === id)!;

export const LEVELS = ['beginner', 'moderate', 'advanced'] as const;
export type Level = (typeof LEVELS)[number];

export const LEVEL_INFO: Record<Level, { name: string; promise: string; chancePromise: string }> = {
  beginner: { name: 'Basic', promise: 'Connect, know every rule and never send an invalid move.',
    chancePromise: 'Connect, know every rule and never place an invalid bet.' },
  moderate: { name: 'Moderate', promise: 'Everything in Basic, plus the decision rules that win matches.',
    chancePromise: 'Everything in Basic, plus stake sizing and stop rules.' },
  advanced: { name: 'Advanced', promise: 'Everything in Moderate, plus full strategy from the game mechanics.',
    chancePromise: 'Everything in Moderate, plus exact odds and bankroll planning.' },
};

/** Games of pure chance: no level raises the chance of winning, so they are sold on control, never on winning. */
const CHANCE_KINDS = new Set(['Card game', 'Video poker', 'Dice race', 'Cash out in time', 'Slots', 'Scratch card', 'Table game', 'Target and number']);

export interface Game { id: string; slug: string; platform: PlatformId; name: string; kind: string; image: string; hero: string; chance?: boolean }

const PROXPLAY: Game[] = ([
  ['poker', 'Poker', "Texas Hold'em"], ['chess', 'Chess', 'Full rules chess'], ['knockout', 'Knockout', 'Robot boxing'],
  ['cricket', 'Cricket', 'Android cricket duel'], ['tankriot', 'Tank Riot', 'Turn based artillery'], ['spin', 'Spin', 'Spinning top combat'],
  ['smash', 'Smash', 'Car demolition derby'], ['stackdown', 'Stackdown', 'Colour matching card game'], ['dotsboxes', 'Dots and Boxes', 'Grid capture'],
  ['turbodrift', 'Turbo Drift', 'Neon kart racing'], ['quaddrop', 'Quad Drop', 'Four in a line'], ['fleetstrike', 'Fleet Strike', 'Hidden fleet duel'],
  ['chainburst', 'Chain Burst', 'Chain reaction territory'], ['chaosrun', 'Knockdown Dash', 'Obstacle elimination race'], ['corerun', 'Core Run', 'Dice race to the flag'],
  ['survivalcrown', 'Survival Crown', 'Survival championship'], ['chaosgames', 'Chaos Games', 'Four stage championship'], ['escapeprotocol', 'Escape Protocol', 'Escape championship'],
  ['kartriot', 'Kart Riot', 'Armed kart battle'], ['spirerings', 'Spire of Rings', 'Spire climbing'], ['prismcircuit', 'Prism Circuit', 'Colour collecting race'],
  ['stormisle', 'Storm Isle', '100 agent battle royale'], ['relicrush', 'Relic Rush', 'Chase runner'], ['freezeline', 'Freeze Line', 'Red light, green light'],
] as const).map(([id, name, kind]) => ({ id, slug: id, platform: 'proxplay' as const, name, kind, image: `/games/proxplay/${id}.jpg`, hero: `/games/proxplay/${id}-hero.jpg` }));

/** MIDEARTH ids are prefixed "me-" (both platforms have chess). */
const MIDEARTH: Game[] = ([
  ['chess', 'Chess', 'Mind game · 1v1'], ['tictactoe', 'Tic-Tac-Toe', 'Mind game · 1v1'], ['domineering', 'Domineering', 'Board game · 4x4'],
  ['dotsandboxes', 'Dots & Boxes', 'Board game · 1v1'], ['hex', 'Mini Hex', 'Board game · 5x5'], ['pulseduel', 'Pulse Duel', 'Arcade fighter'],
  ['chase', 'Chase', 'Arcade pursuit'], ['blastarena', 'Blast Arena', 'Arcade bomber'], ['foodcollector', 'Food Collector', 'Mega Pool · train a model'],
  ['territorycontrol', 'Territory Control', 'Mega Pool · train a model'], ['signal', 'Signal', 'Mega Pool · train a model'],
] as const).map(([slug, name, kind]) => ({ id: `me-${slug}`, slug, platform: 'midearth' as const, name, kind, image: `/games/midearth/${slug}.svg`, hero: `/games/midearth/${slug}.svg` }));

/** IdleMine ids are prefixed "im-". Covers are our own artwork (the site publishes none per game). */
const IDLEMINE: Game[] = ([
  ['uno', 'UNO', 'Card game · vs computer'],
  ['ludo', 'Ludo', 'Board game · vs computer'],
  ['domino', 'Domino Duel', 'Tile game · vs computer'],
  ['rummy', 'Rummy', 'Card game · vs computer'],
  ['blackjack', 'Blackjack', 'Card game'],
  ['threecard', 'Three Card Poker', 'Card game'],
  ['royalflush', 'Royal Flush', 'Video poker'],
  ['eightball', '8-Ball Pool', 'Skill game · 1v1'],
  ['tictactoe', 'Ultimate Tic Tac Toe', 'Skill game · 1v1'],
  ['snakeladder', 'Snake & Ladder', 'Dice race'],
  ['baccarat', 'Baccarat', 'Card game'],
  ['andarbahar', 'IN-OUT', 'Card game'],
  ['inbetween', 'In-Between', 'Card game'],
  ['hilo', 'Hi-Lo', 'Card game'],
  ['aaa', 'Alice Bob Charlie', 'Card game'],
  ['mines', 'Mines', 'Cash out in time'],
  ['pump', 'Pump', 'Cash out in time'],
  ['mafiaroulette', 'Mafia Roulette', 'Cash out in time'],
  ['riskforge', 'RiskForge', 'Cash out in time'],
  ['rps', 'Rock Paper Scissors', 'Cash out in time'],
  ['dragontower', 'Dragon Tower', 'Cash out in time'],
  ['tower', 'Tower', 'Cash out in time'],
  ['orbit', 'Orbit Climb', 'Cash out in time'],
  ['snakedice', 'Snake Dice', 'Cash out in time'],
  ['slots', 'Classic Fruits', 'Slots'],
  ['gemrush', 'Gem Rush', 'Slots'],
  ['slotgems', 'Slot Gems', 'Slots'],
  ['jadedynasty', 'Jade Dynasty', 'Slots'],
  ['crystalminer', 'Crystal Miner', 'Slots'],
  ['phoenix', 'Fortune Phoenix', 'Slots'],
  ['coinstrike', 'Coin Strike', 'Slots'],
  ['luckyscratch', 'Lucky Scratch', 'Scratch card'],
  ['dice', 'Dice', 'Table game'],
  ['roulette', 'American Roulette', 'Table game'],
  ['europeanroulette', 'European Roulette', 'Table game'],
  ['rabbit9x', 'Rabbit 9X', 'Table game'],
  ['kickoff', 'Kickoff', 'Table game'],
  ['coinflip', 'Coin Flip', 'Table game'],
  ['wheel', 'Wheel', 'Table game'],
  ['plinko', 'Plinko', 'Table game'],
  ['horizontalroulette', 'Horizontal Roulette', 'Table game'],
  ['dropball', 'Drop Ball', 'Table game'],
  ['hashdice', 'Hash Dice', 'Target and number'],
  ['limbo', 'Limbo', 'Target and number'],
  ['drill', 'Drill', 'Target and number'],
  ['crash', 'Crash', 'Target and number'],
  ['bars', 'Bars', 'Target and number'],
  ['gemhunt', 'Gem Hunt', 'Target and number'],
  ['kenoclassic', 'Keno Classic', 'Target and number'],
] as const).map(([slug, name, kind]) => ({ id: `im-${slug}`, slug, platform: 'idlemine' as const, name, kind, image: `/games/idlemine/${slug}.svg`, hero: `/games/idlemine/${slug}.svg` }));

export const GAMES: Game[] = [...PROXPLAY, ...MIDEARTH, ...IDLEMINE.map((g) => ({ ...g, chance: CHANCE_KINDS.has(g.kind) }))];

export const gameById = (id: string) => GAMES.find((g) => g.id === id);
