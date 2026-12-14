// Battle state: creating a battle from a map, the speed-ordered turn
// queue, and small helpers every other module shares.

import { CLASSES, MAPS, partyRoster } from './data.js';
import { makeRandom } from './random.js';

let nextId = 1;

export function makeUnit(cls, name, side, x, y, difficulty) {
  const base = CLASSES[cls];
  const isEnemy = side === 'enemy';
  const hp = base.hp + (isEnemy ? difficulty.enemyHp : 0);
  return {
    id: nextId++,
    cls, name, side, x, y,
    px: x, py: y, // pixel-space position in tile units, for animation
    hp, maxHp: hp,
    atk: base.atk + (isEnemy ? difficulty.enemyAtk : 0),
    def: base.def, spd: base.spd, move: base.move,
    range: [...base.range], might: base.might, crit: base.crit || 10,
    weapon: base.weapon, skill: base.skill, title: base.title,
    cooldown: 0,
    draught: side === 'player' ? 1 : 0, // Ember Draught: heal 12, once per battle
    moved: false, acted: false, movedTiles: 0, bonusMove: 0,
    guard: 0, burning: 0, hexed: 0,
    alive: true, flash: 0, lungeX: 0, lungeY: 0,
  };
}

export function createBattle(mapIndex, difficulty, seed) {
  const map = MAPS[mapIndex];
  const units = [];
  partyRoster().forEach((p, i) => {
    const [x, y] = map.party[i];
    units.push(makeUnit(p.cls, p.name, 'player', x, y, difficulty));
  });
  for (const e of map.enemies) {
    units.push(makeUnit(e.cls, e.name, 'enemy', e.x, e.y, difficulty));
  }
  const battle = {
    mapIndex, map, difficulty,
    rng: makeRandom(seed),
    units,
    round: 1,
    queue: [],
    queueIndex: 0,
    activeId: null,
    log: [],
    stats: { dealt: 0, taken: 0, kills: 0, lost: 0, healed: 0 },
    over: null, // 'victory' | 'defeat'
    seizeWin: false,
    pendingWaves: [...(map.reinforcements || [])],
  };
  startRound(battle, true);
  return battle;
}

// A round is every living unit acting once, fastest first. The queue is
// the visible turn order across the top of the screen.
export function startRound(battle, first = false) {
  if (!first) battle.round++;
  // Reinforcement waves ride in at the top of their round and join the
  // queue like everyone else — the objective text warns you they come.
  for (const wave of battle.pendingWaves.filter((w) => w.round === battle.round)) {
    for (const e of wave.units) {
      if (!unitAt(battle, e.x, e.y)) {
        battle.units.push(makeUnit(e.cls, e.name, 'enemy', e.x, e.y, battle.difficulty));
      }
    }
    addLog(battle, `⚠ Reinforcements! ${wave.units.length} more foes ride in from the east.`);
  }
  battle.pendingWaves = battle.pendingWaves.filter((w) => w.round > battle.round);
  battle.queue = battle.units
    .filter((u) => u.alive)
    .sort((a, b) => b.spd - a.spd || a.id - b.id)
    .map((u) => u.id);
  battle.queueIndex = 0;
}

export function unitById(battle, id) {
  return battle.units.find((u) => u.id === id) || null;
}

export function activeUnit(battle) {
  return unitById(battle, battle.activeId);
}

export function unitAt(battle, x, y) {
  return battle.units.find((u) => u.alive && u.x === x && u.y === y) || null;
}

export function living(battle, side) {
  return battle.units.filter((u) => u.alive && u.side === side);
}

export function addLog(battle, text) {
  battle.log.unshift(text);
  if (battle.log.length > 6) battle.log.pop();
}

// Win/lose check after every action. Map II can be won by seizing the
// shrine; map III only needs the Prior dead; everywhere else rout them.
export function checkBattleEnd(battle) {
  if (battle.over) return battle.over;
  if (living(battle, 'player').length === 0) {
    battle.over = 'defeat';
  } else if (battle.seizeWin) {
    battle.over = 'victory';
  } else if (battle.map.bossOnly) {
    const boss = battle.units.find((u) => u.cls === 'boss');
    if (boss && !boss.alive) battle.over = 'victory';
  } else if (living(battle, 'enemy').length === 0 && battle.pendingWaves.length === 0) {
    battle.over = 'victory';
  }
  return battle.over;
}

export function starRating(battle) {
  if (battle.over !== 'victory') return 0;
  let stars = 1;
  if (battle.stats.lost === 0) stars++;
  if (battle.round <= battle.map.par) stars++;
  return stars;
}
