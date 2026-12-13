// Enemy AI: every foe scores every tile it can reach and every target it
// could strike from there — expected damage, kill bonus, counterattack
// risk, terrain cover, and a preference for finishing the wounded and
// sniping the cleric. Hexers curse, the Prior novas a clustered banner,
// captains shieldwall when their line is close. If nothing is in reach,
// the unit advances toward the nearest banner unit, favouring cover.

import { manhattan, movementRange, forecastAttack, terrainAt, skillReady } from './rules.js';
import { living } from './state.js';

function targetValue(target) {
  let value = 0;
  if (target.cls === 'cleric') value += 7; // kill the healer first
  if (target.cls === 'mage') value += 4;
  if (target.cls === 'archer') value += 3;
  value += (1 - target.hp / target.maxHp) * 10; // finish the wounded
  return value;
}

function scoreAttack(battle, unit, tile, target) {
  const ghost = { ...unit, x: tile.x, y: tile.y, movedTiles: tile.path.length - 1 };
  const f = forecastAttack(battle, ghost, target);
  let score = (f.damage * f.hit) / 100;
  score += (f.crit / 100) * (f.critDamage - f.damage) * (f.hit / 100);
  if (f.kills) score += 26 + targetValue(target);
  else score += targetValue(target) * 0.6;
  if (f.counter) {
    score -= ((f.counter.damage * f.counter.hit) / 100) * 0.75;
    if (f.counter.kills) score -= 30; // do not trade your life cheaply
  }
  score += terrainAt(battle, tile.x, tile.y).def * 1.6;
  score += terrainAt(battle, tile.x, tile.y).eva * 0.06;
  if (unit.hp <= unit.maxHp * 0.35) score -= 4; // wounded foes hesitate
  return score;
}

// Decide one enemy activation. Returns a plan the main loop animates:
// { path, action: 'attack'|'skill'|'wait', targetId?, aimX?, aimY? }
export function planEnemyTurn(battle, unit) {
  const reach = movementRange(battle, unit);
  const players = living(battle, 'player');
  if (!players.length) return { path: [[unit.x, unit.y]], action: 'wait' };

  // Skill plans first: they are usually the strongest move available.
  if (skillReady(unit)) {
    if (unit.skill === 'hex') {
      const plan = planHex(battle, unit, reach, players);
      if (plan) return plan;
    }
    if (unit.skill === 'nova') {
      const plan = planNova(battle, unit, reach, players);
      if (plan) return plan;
    }
    if (unit.skill === 'shieldwall') {
      const alliesNear = battle.units.filter((u) => u.alive && u.side === unit.side
        && u.id !== unit.id && manhattan(unit.x, unit.y, u.x, u.y) <= 2).length;
      const foesNear = players.filter((p) => manhattan(unit.x, unit.y, p.x, p.y) <= 4).length;
      if (alliesNear >= 2 && foesNear >= 1 && battle.rng.chance(70)) {
        return { path: [[unit.x, unit.y]], action: 'skill', aimX: unit.x, aimY: unit.y };
      }
    }
  }

  // Best attack from any reachable tile.
  let best = null;
  for (const tile of reach.values()) {
    for (const target of players) {
      const d = manhattan(tile.x, tile.y, target.x, target.y);
      if (d < unit.range[0] || d > unit.range[1]) continue;
      const score = scoreAttack(battle, unit, tile, target) + battle.rng.range(0, 1.5);
      if (!best || score > best.score) best = { score, tile, target };
    }
  }
  if (best && best.score > 1) {
    return { path: best.tile.path, action: 'attack', targetId: best.target.id };
  }

  // Advance: get as close as possible to the nearest player while
  // preferring defensive ground, and don't walk past a good tile.
  let bestTile = null;
  for (const tile of reach.values()) {
    const nearest = Math.min(...players.map((p) => manhattan(tile.x, tile.y, p.x, p.y)));
    const terrain = terrainAt(battle, tile.x, tile.y);
    let score = -nearest * 3 + terrain.def * 1.8 + terrain.eva * 0.08;
    if (terrain.shrine || terrain.fort) score += 3;
    // Ranged units keep a little distance instead of hugging the line.
    if (unit.range[1] > 1 && nearest === 1) score -= 6;
    score += battle.rng.range(0, 0.8);
    if (!bestTile || score > bestTile.score) bestTile = { score, tile };
  }
  return { path: bestTile.tile.path, action: 'wait' };
}

function planHex(battle, unit, reach, players) {
  // Curse the strongest reachable attacker.
  let best = null;
  for (const tile of reach.values()) {
    for (const target of players) {
      const d = manhattan(tile.x, tile.y, target.x, target.y);
      if (d < 1 || d > 3 || target.hexed > 0) continue;
      const score = target.atk + targetValue(target) - tile.cost * 0.2;
      if (!best || score > best.score) best = { score, tile, target };
    }
  }
  if (best && best.score >= 11) {
    return { path: best.tile.path, action: 'skill', aimX: best.target.x, aimY: best.target.y };
  }
  return null;
}

function planNova(battle, unit, reach, players) {
  // Nova only when the cross catches at least two banner units.
  let best = null;
  for (const tile of reach.values()) {
    for (const centre of players) {
      const d = manhattan(tile.x, tile.y, centre.x, centre.y);
      if (d < 1 || d > 3) continue;
      const caught = players.filter((p) => manhattan(centre.x, centre.y, p.x, p.y) <= 1);
      if (caught.length < 2) continue;
      const score = caught.length * 9 + caught.reduce((s, p) => s + targetValue(p), 0);
      if (!best || score > best.score) best = { score, tile, centre };
    }
  }
  if (best) {
    return { path: best.tile.path, action: 'skill', aimX: best.centre.x, aimY: best.centre.y };
  }
  return null;
}
