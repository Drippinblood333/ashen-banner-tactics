// The tactics rules: movement range with terrain costs, attack ranges,
// damage forecasts (shown before you commit), and resolving attacks,
// skills and status effects. Pure logic — no drawing, no input.

import { COLS, ROWS, SKILLS, TERRAIN } from './data.js';
import { addLog, unitAt } from './state.js';

export const key = (x, y) => `${x},${y}`;
export const manhattan = (ax, ay, bx, by) => Math.abs(ax - bx) + Math.abs(ay - by);
export const inBounds = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS;

export function terrainAt(battle, x, y) {
  return TERRAIN[battle.map.terrain[y][x]];
}

export function terrainChar(battle, x, y) {
  return battle.map.terrain[y][x];
}

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

// Dijkstra over terrain costs. Enemies block passage; allies can be
// passed through but not stopped on. Returns Map key -> {x,y,cost,path}.
export function movementRange(battle, unit) {
  const budget = unit.move + unit.bonusMove;
  const best = new Map();
  const start = { x: unit.x, y: unit.y, cost: 0, path: [[unit.x, unit.y]] };
  best.set(key(unit.x, unit.y), start);
  const frontier = [start];
  while (frontier.length) {
    frontier.sort((a, b) => a.cost - b.cost);
    const cur = frontier.shift();
    if (cur.cost > best.get(key(cur.x, cur.y)).cost) continue;
    for (const [dx, dy] of DIRS) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (!inBounds(nx, ny)) continue;
      const cost = cur.cost + terrainAt(battle, nx, ny).cost;
      if (cost > budget) continue;
      const occupant = unitAt(battle, nx, ny);
      if (occupant && occupant.side !== unit.side) continue;
      const prev = best.get(key(nx, ny));
      if (prev && prev.cost <= cost) continue;
      const node = { x: nx, y: ny, cost, path: [...cur.path, [nx, ny]] };
      best.set(key(nx, ny), node);
      frontier.push(node);
    }
  }
  // Cannot end on an occupied tile (except your own start).
  for (const [k, node] of best) {
    const occupant = unitAt(battle, node.x, node.y);
    if (occupant && occupant.id !== unit.id) best.delete(k);
  }
  return best;
}

// Tiles a unit could attack from where it stands (for the red overlay),
// plus every enemy actually in weapon range right now.
export function attackTiles(unit, range = unit.range) {
  const tiles = [];
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const d = manhattan(unit.x, unit.y, x, y);
      if (d >= range[0] && d <= range[1]) tiles.push([x, y]);
    }
  }
  return tiles;
}

export function targetsInRange(battle, unit, range = unit.range, side = null) {
  const want = side || (unit.side === 'player' ? 'enemy' : 'player');
  return battle.units.filter((u) => {
    if (!u.alive || u.side !== want) return false;
    const d = manhattan(unit.x, unit.y, u.x, u.y);
    return d >= range[0] && d <= range[1];
  });
}

export function effectiveAtk(unit) {
  return unit.atk - (unit.hexed > 0 ? 4 : 0);
}

export function effectiveDef(battle, unit) {
  return unit.def - (unit.hexed > 0 ? 2 : 0) + terrainAt(battle, unit.x, unit.y).def + unit.guard;
}

// The forecast panel: exactly what will happen, before you commit.
// Charge bonus, high ground, cover and hexes are all in here.
export function forecastAttack(battle, attacker, defender) {
  const defTerrain = terrainAt(battle, defender.x, defender.y);
  const atkTerrain = terrainAt(battle, attacker.x, attacker.y);
  let hit = 88 - defTerrain.eva;
  if (atkTerrain.high && !defTerrain.high) hit += 10;
  if (defTerrain.high && !atkTerrain.high && attacker.range[1] > 1) hit -= 8;
  hit = Math.max(45, Math.min(98, hit));
  let damage = effectiveAtk(attacker) + attacker.might - effectiveDef(battle, defender);
  let charge = false;
  if (attacker.cls === 'rider' && attacker.movedTiles >= 4) {
    damage += 3;
    charge = true;
  }
  damage = Math.max(1, damage);
  const critDamage = Math.floor(damage * 1.5);
  const kills = damage >= defender.hp;
  // Counterattack, if the defender survives and can reach back.
  let counter = null;
  const d = manhattan(attacker.x, attacker.y, defender.x, defender.y);
  if (!kills && d >= defender.range[0] && d <= defender.range[1]) {
    const c = forecastRaw(battle, defender, attacker);
    counter = { damage: c.damage, hit: c.hit, kills: c.damage >= attacker.hp };
  }
  return { hit, damage, crit: attacker.crit, critDamage, kills, charge, counter };
}

function forecastRaw(battle, attacker, defender) {
  const defTerrain = terrainAt(battle, defender.x, defender.y);
  const hit = Math.max(45, Math.min(98, 88 - defTerrain.eva));
  const damage = Math.max(1, effectiveAtk(attacker) + attacker.might - effectiveDef(battle, defender));
  return { hit, damage };
}

// Resolve one strike. Returns an event describing what happened so the
// presentation layer can animate it: {hit, crit, damage, killed}.
export function resolveStrike(battle, attacker, defender, forecast) {
  const rng = battle.rng;
  if (!rng.chance(forecast.hit)) {
    addLog(battle, `${attacker.name} missed ${defender.name} (${forecast.hit}% hit).`);
    return { hit: false, crit: false, damage: 0, killed: false };
  }
  const crit = rng.chance(forecast.crit);
  const damage = crit ? forecast.critDamage : forecast.damage;
  return applyDamage(battle, attacker, defender, damage, crit);
}

export function applyDamage(battle, source, target, damage, crit = false) {
  target.hp = Math.max(0, target.hp - damage);
  target.flash = 1;
  if (source && source.side === 'player') battle.stats.dealt += damage;
  if (target.side === 'player') battle.stats.taken += damage;
  const killed = target.hp <= 0 && target.alive;
  if (killed) {
    if (source) addLog(battle, `${source.name} hits ${target.name} for ${damage}${crit ? ' — CRITICAL!' : ''}.`);
    target.alive = false;
    if (target.side === 'enemy') battle.stats.kills++;
    else battle.stats.lost++;
    addLog(battle, `${target.name} has fallen!`);
  } else if (source) {
    addLog(battle, `${source.name} hits ${target.name} for ${damage}${crit ? ' — CRITICAL!' : ''}.`);
  }
  return { hit: true, crit, damage, killed };
}

export function skillOf(unit) {
  return unit.skill ? SKILLS[unit.skill] : null;
}

export function skillReady(unit) {
  return !!unit.skill && unit.cooldown <= 0;
}

// Tiles a skill would affect if aimed at (tx, ty): a cross for area
// skills, the single tile otherwise.
export function skillArea(unit, tx, ty) {
  const skill = skillOf(unit);
  if (!skill) return [];
  if (skill.aoe === 'cross') {
    return [[tx, ty], [tx + 1, ty], [tx - 1, ty], [tx, ty + 1], [tx, ty - 1]]
      .filter(([x, y]) => inBounds(x, y));
  }
  return [[tx, ty]];
}

export function skillTargets(battle, unit, tx, ty) {
  const skill = skillOf(unit);
  if (!skill) return [];
  const tiles = new Set(skillArea(unit, tx, ty).map(([x, y]) => key(x, y)));
  return battle.units.filter((u) => {
    if (!u.alive || !tiles.has(key(u.x, u.y))) return false;
    if (skill.target === 'ally') return u.side === unit.side;
    return u.side !== unit.side; // tile / enemy skills hurt the other side
  });
}

export function canAimSkillAt(battle, unit, tx, ty) {
  const skill = skillOf(unit);
  if (!skill || !inBounds(tx, ty)) return false;
  if (skill.target === 'self') return tx === unit.x && ty === unit.y;
  const d = manhattan(unit.x, unit.y, tx, ty);
  if (d < skill.range[0] || d > skill.range[1]) return false;
  if (skill.target === 'ally') {
    const u = unitAt(battle, tx, ty);
    return !!u && u.side === unit.side;
  }
  if (skill.target === 'enemy') {
    const u = unitAt(battle, tx, ty);
    return !!u && u.side !== unit.side;
  }
  return true; // tile skills can be aimed at any tile in range
}

// Apply a skill. Returns a list of per-target events for animation.
export function applySkill(battle, unit, tx, ty) {
  const skill = skillOf(unit);
  unit.cooldown = skill.cooldown;
  const events = [];
  if (unit.skill === 'shieldwall') {
    const allies = battle.units.filter((u) => u.alive && u.side === unit.side
      && manhattan(unit.x, unit.y, u.x, u.y) <= 1);
    for (const ally of allies) {
      ally.guard = 4;
      events.push({ unit: ally, kind: 'guard' });
    }
    addLog(battle, `${unit.name} raises a Shieldwall (+4 DEF).`);
  } else if (unit.skill === 'gallop') {
    unit.bonusMove += 3;
    unit.moved = false; // galloping reopens movement
    events.push({ unit, kind: 'gallop' });
    addLog(battle, `${unit.name} gallops (+3 movement).`);
  } else if (unit.skill === 'mend') {
    const target = unitAt(battle, tx, ty);
    const healed = Math.min(14, target.maxHp - target.hp);
    target.hp += healed;
    if (unit.side === 'player') battle.stats.healed += healed;
    events.push({ unit: target, kind: 'heal', amount: healed });
    addLog(battle, `${unit.name} mends ${target.name} for ${healed} HP.`);
  } else if (unit.skill === 'hex') {
    const target = unitAt(battle, tx, ty);
    target.hexed = 2;
    events.push({ unit: target, kind: 'hex' });
    addLog(battle, `${unit.name} hexes ${target.name} (−4 ATK, −2 DEF).`);
  } else if (unit.skill === 'volley' || unit.skill === 'nova') {
    const isNova = unit.skill === 'nova';
    const baseDamage = isNova ? 9 : 7;
    const hitChance = isNova ? 90 : 80;
    addLog(battle, `${unit.name} unleashes ${skill.name}!`);
    for (const target of skillTargets(battle, unit, tx, ty)) {
      if (!battle.rng.chance(hitChance)) {
        addLog(battle, `${target.name} dodges the ${isNova ? 'flames' : 'arrows'}.`);
        events.push({ unit: target, kind: 'miss' });
        continue;
      }
      const damage = Math.max(1, baseDamage - Math.floor(effectiveDef(battle, target) / 3));
      const result = applyDamage(battle, unit, target, damage);
      if (isNova && target.alive) target.burning = 2;
      events.push({ unit: target, kind: isNova ? 'burn' : 'arrow', ...result });
    }
  }
  return events;
}

// Start-of-activation upkeep: burning ticks, shrines and forts heal,
// guard expires, cooldowns tick down.
export function beginActivation(battle, unit) {
  unit.moved = false;
  unit.acted = false;
  unit.movedTiles = 0;
  unit.bonusMove = 0;
  unit.guard = 0;
  if (unit.cooldown > 0) unit.cooldown--;
  const events = [];
  if (unit.burning > 0) {
    unit.burning--;
    const result = applyDamage(battle, null, unit, 3);
    addLog(battle, `${unit.name} burns for 3.`);
    events.push({ unit, kind: 'burn', ...result });
  }
  const terrain = terrainAt(battle, unit.x, unit.y);
  if (unit.alive && (terrain.shrine || terrain.fort) && unit.hp < unit.maxHp) {
    const healed = Math.min(6, unit.maxHp - unit.hp);
    unit.hp += healed;
    addLog(battle, `The ${terrain.name} restores ${unit.name} (+${healed} HP).`);
    events.push({ unit, kind: 'heal', amount: healed });
  }
  if (unit.hexed > 0) unit.hexed--;
  return events;
}
