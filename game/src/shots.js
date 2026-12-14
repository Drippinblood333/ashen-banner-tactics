// Staged screenshot scenes (?shot=cover|skill|campaign|victory).
// Each one arranges genuine mid-battle state — real units, real ranges,
// real forecasts — and lets the game's own renderer draw it. Nothing is
// composited or faked; these are positions a player can reach.

import { addLog } from './state.js';

function place(battle, name, x, y, hp) {
  const unit = battle.units.find((u) => u.name === name);
  if (!unit) return null;
  unit.x = x;
  unit.y = y;
  unit.px = x;
  unit.py = y;
  if (hp !== undefined) unit.hp = hp;
  return unit;
}

function placeEnemies(battle, spots) {
  const enemies = battle.units.filter((u) => u.side === 'enemy');
  spots.forEach(([x, y, hp], i) => {
    const unit = enemies[i];
    if (!unit) return;
    unit.x = x;
    unit.y = y;
    unit.px = x;
    unit.py = y;
    if (hp !== undefined) unit.hp = hp;
  });
  return enemies;
}

function setQueue(battle, names) {
  const byName = new Map(battle.units.map((u) => [u.name, u]));
  const ordered = names.map((n) => byName.get(n)).filter(Boolean);
  const rest = battle.units.filter((u) => u.alive && !ordered.includes(u));
  battle.queue = [...ordered, ...rest].map((u) => u.id);
  battle.queueIndex = 0;
  battle.activeId = battle.queue[0];
}

export function stageShot(app, name, api) {
  if (name === 'campaign') {
    app.screen = 'campaign';
    app.stars = { ford: 3, terraces: 2, chapel: 1 };
    app.mouse = { x: 640, y: 300 };
    return;
  }

  if (name === 'skill') {
    api.startBattle(2);
    const battle = app.battle;
    battle.round = 3;
    place(battle, 'Ser Branna', 6, 5, 27);
    place(battle, 'Wren', 5, 3, 24);
    place(battle, 'Cato', 8, 4, 19);
    place(battle, 'Mother Sef', 6, 6, 25);
    place(battle, 'Ysolde', 7, 6, 22);
    placeEnemies(battle, [
      [11, 5, 20], [10, 2, 18], [9, 6, 32], [12, 4, 16],
      [10, 4, 29], [11, 4, 38],
    ]);
    setQueue(battle, ['Cato', 'The Ashen Prior', 'Ysolde', 'Wren', 'Captain Varg', 'Mother Sef', 'Ser Branna']);
    battle.log = [];
    addLog(battle, 'Captain Varg hits Ser Branna for 6.');
    addLog(battle, 'Wren hits Crossbow for 8.');
    addLog(battle, 'The Ashen Prior is gathering embers…');
    app.phase = 'player';
    app.mode = 'skill';
    app.cursorTile = [11, 4];
    app.banner = null;
    app.hint = '✦ Ember Nova: blast a tile and its neighbours — 9 damage and Burning. Four foes in the cross!';
    api.refreshRanges();
    return;
  }

  if (name === 'victory') {
    api.startBattle(0);
    const battle = app.battle;
    battle.round = 5;
    place(battle, 'Ser Branna', 9, 4, 28);
    place(battle, 'Wren', 8, 3, 24);
    place(battle, 'Cato', 7, 5, 18);
    place(battle, 'Mother Sef', 8, 5, 25);
    place(battle, 'Ysolde', 10, 5, 21);
    for (const enemy of battle.units.filter((u) => u.side === 'enemy')) {
      enemy.alive = false;
      enemy.hp = 0;
    }
    battle.stats = { dealt: 148, taken: 41, kills: 5, lost: 0, healed: 14 };
    battle.over = 'victory';
    app.phase = 'over';
    app.resultStars = 3;
    app.overlay = 'result';
    app.banner = null;
    battle.log = [];
    addLog(battle, 'Brute has fallen!');
    addLog(battle, 'Ysolde hits Brute for 12 — CRITICAL!');
    api.refreshRanges();
    return;
  }

  // cover (default): mid-battle at the ford, archer about to shoot.
  api.startBattle(0);
  const battle = app.battle;
  battle.round = 2;
  place(battle, 'Ser Branna', 6, 4, 29);
  place(battle, 'Wren', 5, 4, 24);
  place(battle, 'Cato', 5, 6, 22);
  place(battle, 'Mother Sef', 4, 5, 25);
  place(battle, 'Ysolde', 5, 3, 26);
  const enemies = placeEnemies(battle, [
    [8, 4, 16], [9, 5, 23], [10, 3, 19], [11, 4, 18], [12, 5, 34],
  ]);
  setQueue(battle, ['Wren', 'Raider', 'Ysolde', 'Mother Sef', 'Ser Branna', 'Cato', 'Hexer', 'Brute']);
  battle.log = [];
  addLog(battle, 'Ser Branna raises a Shieldwall (+4 DEF).');
  addLog(battle, 'Raider hits Ser Branna for 3.');
  addLog(battle, 'Ysolde hits Raider for 10.');
  app.phase = 'player';
  app.mode = 'move';
  app.pendingTargetId = enemies[0].id;
  app.cursorTile = [8, 4];
  app.banner = null;
  app.hint = 'Forecast vs Raider — click again to strike, or move Wren on a blue tile first.';
  api.refreshRanges();
}
