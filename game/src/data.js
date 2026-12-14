// Ashen Banner — all game data: terrain, unit classes, skills and the
// four campaign maps. Everything here is original: names, stats, maps.

export const COLS = 14;
export const ROWS = 10;

// Terrain legend used by the map strings below.
// cost: movement points to enter (Infinity = impassable)
// def: damage soaked while standing here, eva: hit-chance penalty for attackers
export const TERRAIN = {
  '.': { name: 'Ashen Plain', cost: 1, def: 0, eva: 0 },
  'f': { name: 'Cinderwood', cost: 2, def: 2, eva: 15 },
  'h': { name: 'Ember Hill', cost: 2, def: 2, eva: 5, high: true },
  '~': { name: 'The Ninth Ford', cost: Infinity, def: 0, eva: 0, water: true },
  '=': { name: 'Plank Bridge', cost: 1, def: 0, eva: 0 },
  'r': { name: 'Broken Ruin', cost: 2, def: 3, eva: 10 },
  'm': { name: 'Silt Marsh', cost: 3, def: 0, eva: -10 },
  'S': { name: 'Ember Shrine', cost: 1, def: 1, eva: 0, shrine: true },
  'F': { name: 'Banner Fort', cost: 1, def: 3, eva: 10, fort: true },
  '#': { name: 'Basalt Wall', cost: Infinity, def: 0, eva: 0, wall: true },
};

// Unit classes. range is [min, max] in Manhattan tiles. might is added to atk.
export const CLASSES = {
  knight: {
    title: 'Banner Knight', hp: 40, atk: 10, def: 7, spd: 6, move: 4, range: [1, 1], might: 5,
    weapon: 'Oathblade', skill: 'shieldwall', blurb: 'Armoured anchor of the line.',
  },
  archer: {
    title: 'Ford Archer', hp: 28, atk: 9, def: 4, spd: 9, move: 5, range: [2, 3], might: 5, crit: 15,
    weapon: 'Yew Longbow', skill: 'volley', blurb: 'Deadly at two or three tiles.',
  },
  mage: {
    title: 'Ember Mage', hp: 26, atk: 12, def: 3, spd: 7, move: 4, range: [1, 2], might: 5,
    weapon: 'Cinder Staff', skill: 'nova', blurb: 'Burns clustered foes.',
  },
  cleric: {
    title: 'Shrine Cleric', hp: 30, atk: 7, def: 5, spd: 8, move: 5, range: [1, 1], might: 4,
    weapon: 'Bell Mace', skill: 'mend', blurb: 'Keeps the banner standing.',
  },
  rider: {
    title: 'Ash Rider', hp: 34, atk: 10, def: 5, spd: 11, move: 7, range: [1, 1], might: 5,
    weapon: 'Ford Lance', skill: 'gallop', blurb: 'Charges far, hits harder.',
  },
  raider: {
    title: 'Ford Raider', hp: 25, atk: 7, def: 3, spd: 8, move: 5, range: [1, 1], might: 5,
    weapon: 'Notched Axe', skill: null, blurb: 'Fast, reckless, numerous.',
  },
  crossbow: {
    title: 'Silt Crossbow', hp: 21, atk: 7, def: 3, spd: 6, move: 4, range: [2, 3], might: 5,
    weapon: 'Crank Crossbow', skill: null, blurb: 'Picks at your back line.',
  },
  hexer: {
    title: 'Mire Hexer', hp: 20, atk: 9, def: 2, spd: 7, move: 4, range: [1, 2], might: 4,
    weapon: 'Bog Charm', skill: 'hex', blurb: 'Curses the strong weak.',
  },
  brute: {
    title: 'Basalt Brute', hp: 38, atk: 10, def: 5, spd: 4, move: 4, range: [1, 1], might: 6,
    weapon: 'Quarry Maul', skill: null, blurb: 'A wall that swings back.',
  },
  captain: {
    title: 'Raider Captain', hp: 34, atk: 10, def: 5, spd: 8, move: 5, range: [1, 1], might: 6,
    weapon: 'Stolen Oathblade', skill: 'shieldwall', blurb: 'Leads the ford raiders.',
  },
  boss: {
    title: 'The Ashen Prior', hp: 42, atk: 11, def: 5, spd: 7, move: 4, range: [1, 2], might: 6,
    weapon: 'Prior’s Censer', skill: 'nova', blurb: 'He burned the chapel himself.',
  },
  pyre: {
    title: 'Pyre Acolyte', hp: 22, atk: 10, def: 2, spd: 8, move: 4, range: [1, 2], might: 5,
    weapon: 'Ember Thurible', skill: 'nova', blurb: 'The Prior’s fire, carried on.',
  },
  warden: {
    title: 'Gate Warden', hp: 46, atk: 11, def: 6, spd: 5, move: 4, range: [1, 1], might: 6,
    weapon: 'Gatehouse Halberd', skill: 'shieldwall', blurb: 'Nothing passes the Banner Gate.',
  },
};

export const SKILLS = {
  shieldwall: {
    name: 'Shieldwall', cooldown: 3, target: 'self',
    text: 'You and adjacent allies gain +4 DEF until your next turn.',
  },
  volley: {
    name: 'Sky Volley', cooldown: 3, target: 'tile', range: [2, 4], aoe: 'cross',
    text: 'Rain arrows on a tile and its neighbours: 7 damage, 80% hit.',
  },
  nova: {
    name: 'Ember Nova', cooldown: 3, target: 'tile', range: [1, 3], aoe: 'cross',
    text: 'Blast a tile and its neighbours: 9 damage and Burning.',
  },
  mend: {
    name: 'Mend', cooldown: 2, target: 'ally', range: [0, 2],
    text: 'Restore 14 HP to an ally within 2 tiles (or yourself).',
  },
  gallop: {
    name: 'Gallop', cooldown: 3, target: 'self',
    text: 'Gain +3 movement this turn. Charge: +3 damage after moving 4+.',
  },
  hex: {
    name: 'Withering Hex', cooldown: 3, target: 'enemy', range: [1, 3],
    text: 'Curse a foe: −4 ATK and −2 DEF until its next turn ends.',
  },
};

const PARTY = [
  { cls: 'knight', name: 'Ser Branna' },
  { cls: 'archer', name: 'Wren' },
  { cls: 'mage', name: 'Cato' },
  { cls: 'cleric', name: 'Mother Sef' },
  { cls: 'rider', name: 'Ysolde' },
];

// Each map: 10 strings of 14 terrain chars, party start tiles, enemy roster.
export const MAPS = [
  {
    id: 'ford',
    name: 'I · The Ember Ford',
    objective: 'Rout every raider',
    brief: 'Raiders hold the plank bridge. Cross the ford, use the cinderwood for cover, and break them before they burn the toll-house.',
    terrain: [
      '....ff~~....f.',
      '..f...~~..f...',
      '.....f~~......',
      '.h....~~..h.f.',
      '......==......',
      '..f...==...r..',
      '......~~......',
      '.r..f.~~..f...',
      '......~~....h.',
      '....f.~~..f...',
    ],
    party: [[1, 4], [1, 3], [0, 5], [1, 6], [0, 4]],
    enemies: [
      { cls: 'raider', name: 'Raider', x: 8, y: 4 },
      { cls: 'raider', name: 'Raider', x: 9, y: 5 },
      { cls: 'crossbow', name: 'Crossbow', x: 10, y: 3 },
      { cls: 'hexer', name: 'Hexer', x: 11, y: 4 },
      { cls: 'brute', name: 'Brute', x: 12, y: 5 },
    ],
    par: 5,
  },
  {
    id: 'terraces',
    name: 'II · Cinder Terraces',
    objective: 'Seize the Ember Shrine — or rout them',
    brief: 'Terraced hills, basalt walls and one shrine worth a war. Hold the high ground, or send Ysolde galloping for the shrine tile.',
    terrain: [
      '..hh..##....f.',
      '.h....##..hh..',
      '....f.....h...',
      '..r...ff......',
      '.....f..S..r..',
      '.f.......ff...',
      '....##....h...',
      '.h..##..f.....',
      '......r....f..',
      '..f......hh...',
    ],
    party: [[1, 4], [0, 3], [1, 6], [0, 5], [1, 5]],
    enemies: [
      { cls: 'raider', name: 'Raider', x: 9, y: 3 },
      { cls: 'crossbow', name: 'Crossbow', x: 11, y: 2 },
      { cls: 'raider', name: 'Raider', x: 10, y: 5 },
      { cls: 'hexer', name: 'Hexer', x: 12, y: 4 },
      { cls: 'brute', name: 'Brute', x: 9, y: 6 },
      { cls: 'captain', name: 'Captain Varg', x: 11, y: 4 },
    ],
    seize: [8, 4],
    par: 7,
  },
  {
    id: 'chapel',
    name: 'III · The Sunken Chapel',
    objective: 'Defeat the Ashen Prior',
    brief: 'Marsh, drowned ruins and the man who burned them. The Prior’s nova punishes a clustered banner — spread out, strike, scatter.',
    terrain: [
      '.mm..r....mm..',
      '..m......r..m.',
      '.r..ff......r.',
      '....f..FF.....',
      '..m....FF..m..',
      '.....mm.......',
      '.f...mm....f..',
      '....r....r....',
      '..mm......mm..',
      '.r...f..f...r.',
    ],
    party: [[1, 4], [0, 3], [1, 6], [0, 5], [2, 5]],
    enemies: [
      { cls: 'raider', name: 'Raider', x: 9, y: 3 },
      { cls: 'hexer', name: 'Hexer', x: 10, y: 2 },
      { cls: 'brute', name: 'Brute', x: 9, y: 5 },
      { cls: 'crossbow', name: 'Crossbow', x: 12, y: 3 },
      { cls: 'captain', name: 'Captain Varg', x: 10, y: 4 },
      { cls: 'boss', name: 'The Ashen Prior', x: 11, y: 4 },
    ],
    bossOnly: true,
    par: 7,
    reinforcements: [
      { round: 4, units: [
        { cls: 'raider', name: 'Raider', x: 13, y: 2 },
        { cls: 'pyre', name: 'Pyre Acolyte', x: 13, y: 7 },
      ] },
    ],
  },
  {
    id: 'gate',
    name: 'IV · The Banner Gate',
    objective: 'Rout the gate garrison',
    brief: 'The last road home runs through the Banner Gate, and the Warden has barred it. Forts heal, walls funnel, and his pyre acolytes burn anything that clusters. More raiders ride in on round 3 — finish fast or hold the forts.',
    terrain: [
      '..f...##....f.',
      '....f.##..r...',
      '.h....##....h.',
      '......##..F...',
      '..r...==......',
      '......==..f...',
      '.f....##......',
      '....h.##..r...',
      '..F...##....f.',
      '....f.##......',
    ],
    party: [[1, 4], [0, 3], [1, 6], [0, 5], [2, 5]],
    enemies: [
      { cls: 'raider', name: 'Raider', x: 9, y: 3 },
      { cls: 'pyre', name: 'Pyre Acolyte', x: 11, y: 2 },
      { cls: 'crossbow', name: 'Crossbow', x: 12, y: 4 },
      { cls: 'brute', name: 'Brute', x: 9, y: 6 },
      { cls: 'hexer', name: 'Hexer', x: 11, y: 7 },
      { cls: 'warden', name: 'Gate Warden', x: 10, y: 4 },
    ],
    par: 8,
    reinforcements: [
      { round: 3, units: [
        { cls: 'raider', name: 'Raider', x: 13, y: 1 },
        { cls: 'rider', name: 'Outrider', x: 13, y: 8 },
      ] },
    ],
  },
];

export function partyRoster() {
  return PARTY.map((p) => ({ ...p }));
}

export const DIFFICULTIES = [
  { id: 'story', name: 'Story', enemyHp: -4, enemyAtk: -1 },
  { id: 'normal', name: 'Normal', enemyHp: 0, enemyAtk: 0 },
  { id: 'hard', name: 'Hard', enemyHp: 5, enemyAtk: 1 },
];
