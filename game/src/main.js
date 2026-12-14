// Ashen Banner — main loop and orchestration: screens, the activation
// cycle (fastest unit first), player input (mouse + keyboard), enemy
// turns, combat animation, and battle settlement. Rules live in
// rules.js, enemy thinking in ai.js, all drawing in render.js.

import { COLS, ROWS, DIFFICULTIES, MAPS } from './data.js';
import { createBattle, startRound, activeUnit, unitById, unitAt, addLog, checkBattleEnd, starRating } from './state.js';
import {
  movementRange, targetsInRange, forecastAttack, resolveStrike, applySkill,
  beginActivation, canAimSkillAt, skillArea, skillOf, skillReady, key, attackTiles,
} from './rules.js';
import { planEnemyTurn } from './ai.js';
import { drawScene, W, H, TILE, tileToPx, pxToTile } from './render.js';
import { sfx, setMusic, setMuted, isMuted, unlockAudio } from './audio.js';
import { stageShot } from './shots.js';

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed')) || 20261214;
const shotName = params.get('shot');
const SPEED = params.has('fast') ? 0.18 : 1;

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');

function fitCanvas() {
  const scale = Math.min(innerWidth / W, innerHeight / H);
  canvas.width = W;
  canvas.height = H;
  canvas.style.width = `${Math.floor(W * scale)}px`;
  canvas.style.height = `${Math.floor(H * scale)}px`;
}
addEventListener('resize', fitCanvas);
fitCanvas();

function loadStars() {
  try {
    return JSON.parse(localStorage.getItem('ashen-banner-stars') || '{}');
  } catch {
    return {};
  }
}

const app = {
  screen: 'campaign',
  overlay: null,
  battle: null,
  phase: 'menu', // player | anim | ai | over | menu
  mode: 'move', // move | skill
  difficulty: DIFFICULTIES[1],
  stars: loadStars(),
  resultStars: 0,
  mouse: { x: -99, y: -99 },
  cursorTile: [-1, -1],
  buttons: [],
  moveRange: new Map(),
  attackable: [],
  skillTiles: null,
  skillAim: null,
  pathPreview: null,
  forecast: null,
  pendingTargetId: null,
  inspectId: null,
  canUndo: false,
  undoPos: null,
  hint: '',
  banner: null,
  particles: [],
  floaters: [],
  projectiles: [],
  tweens: [],
  time: 0,
  muted: false,
  busy: false,
};

function setStatus(text) {
  if (statusEl) statusEl.textContent = text;
}

function showBanner(title, sub = '', ttl = 1500) {
  app.banner = { title, sub, ttl };
}

// ------------------------------------------------------------- animation

function tween(duration, update) {
  return new Promise((resolve) => {
    app.tweens.push({ duration: duration * SPEED, elapsed: 0, update, resolve });
  });
}

const sleep = (ms) => tween(ms, () => {});

function tileCentre(x, y) {
  const [px, py] = tileToPx(x, y);
  return [px + TILE / 2, py + TILE / 2];
}

function spawnParticles(x, y, color, count = 16, speed = 130) {
  const [cx, cy] = tileCentre(x, y);
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const v = speed * (0.3 + Math.random() * 0.9);
    app.particles.push({
      x: cx, y: cy, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v - 60,
      life: 550, maxLife: 550, size: 2 + Math.random() * 3.5, color,
    });
  }
}

function floater(x, y, text, color = '#fff', size = 21) {
  const [cx, cy] = tileCentre(x, y);
  app.floaters.push({ x: cx, y: cy - 26, text, color, size, life: 1150 });
}

async function animatePath(unit, path) {
  if (!path || path.length < 2) return;
  for (let i = 1; i < path.length; i++) {
    const [fx, fy] = path[i - 1];
    const [tx, ty] = path[i];
    sfx.step();
    await tween(150, (k) => {
      unit.px = fx + (tx - fx) * k;
      unit.py = fy + (ty - fy) * k;
    });
  }
  unit.px = unit.x;
  unit.py = unit.y;
}

async function animateProjectile(attacker, defender, color) {
  const [x1, y1] = tileCentre(attacker.x, attacker.y);
  const [x2, y2] = tileCentre(defender.x, defender.y);
  const proj = { x: x1, y: y1 - 14, vx: 0, vy: 0, color };
  app.projectiles.push(proj);
  await tween(300, (k) => {
    proj.x = x1 + (x2 - x1) * k;
    proj.y = (y1 - 14) + (y2 - 14 - (y1 - 14)) * k - Math.sin(k * Math.PI) * 26;
    proj.vx = (x2 - x1) * 3;
    proj.vy = (y2 - y1) * 3;
  });
  app.projectiles = app.projectiles.filter((p) => p !== proj);
}

async function animateLunge(attacker, defender) {
  const dx = Math.sign(defender.x - attacker.x) * 0.34;
  const dy = Math.sign(defender.y - attacker.y) * 0.34;
  await tween(130, (k) => { attacker.lungeX = dx * k; attacker.lungeY = dy * k; });
  await tween(170, (k) => { attacker.lungeX = dx * (1 - k); attacker.lungeY = dy * (1 - k); });
  attacker.lungeX = 0;
  attacker.lungeY = 0;
}

// ------------------------------------------------------------ battle flow

function startBattle(mapIndex) {
  app.battle = createBattle(mapIndex, app.difficulty, seed + mapIndex * 7919);
  app.screen = 'battle';
  app.overlay = null;
  app.mode = 'move';
  app.pendingTargetId = null;
  app.inspectId = null;
  app.canUndo = false;
  app.particles = [];
  app.floaters = [];
  app.projectiles = [];
  addLog(app.battle, `${app.battle.map.name} — ${app.battle.map.objective}.`);
  setMusic('battle');
  showBanner(app.battle.map.name, app.battle.map.objective, 1700);
  setStatus(`${app.battle.map.name}. ${app.battle.map.objective}. Fastest unit acts first.`);
  advance();
}

function refreshRanges() {
  const battle = app.battle;
  const active = activeUnit(battle);
  app.moveRange = new Map();
  app.attackable = [];
  app.skillTiles = null;
  app.skillAim = null;
  app.pathPreview = null;
  app.forecast = null;
  if (!active || battle.over) return;
  if (active.side === 'player' && app.phase === 'player') {
    if (!active.moved) app.moveRange = movementRange(battle, active);
    if (!active.acted) app.attackable = targetsInRange(battle, active);
    const skill = skillOf(active);
    if (app.mode === 'skill' && skill && skill.range) {
      app.skillTiles = attackTiles(active, skill.range);
      const [hx, hy] = app.cursorTile;
      if (canAimSkillAt(battle, active, hx, hy)) {
        app.skillAim = { x: hx, y: hy, area: skillArea(active, hx, hy) };
      }
    }
    const [hx, hy] = app.cursorTile;
    const node = app.moveRange.get(key(hx, hy));
    if (node && app.mode !== 'skill') app.pathPreview = node;
    // Forecast: pending target wins, else a hovered attackable foe.
    let target = app.pendingTargetId ? unitById(battle, app.pendingTargetId) : null;
    if (!target) target = app.attackable.find((u) => u.x === hx && u.y === hy) || null;
    if (target && target.alive && app.attackable.includes(target)) {
      app.forecast = { attacker: active, defender: target, ...forecastAttack(battle, active, target) };
    }
  }
}

function playerHint(unit) {
  if (unit.acted && !unit.moved) return `${unit.name} can still move — blue tiles — then press E to end the turn.`;
  if (unit.moved && !unit.acted) {
    return app.attackable.length
      ? `Click a red-ringed foe for the forecast, click again to strike. Or use ${skillOf(unit)?.name || 'a skill'} (2).`
      : `No foe in range. Use a skill (2) or press E to end ${unit.name}’s turn.`;
  }
  return `${unit.name}’s turn: click a blue tile to move, a red-ringed foe to attack, or press 2 for ${skillOf(unit)?.name || 'skill'}.`;
}

async function advance() {
  if (app.busy) return;
  app.busy = true;
  try {
    const battle = app.battle;
    while (!battle.over) {
      if (app.screen !== 'battle') return;
      if (battle.queueIndex >= battle.queue.length) {
        startRound(battle);
        showBanner(`ROUND ${battle.round}`, '', 1100);
        sfx.turn();
        await sleep(650);
        continue;
      }
      const unit = unitById(battle, battle.queue[battle.queueIndex]);
      if (!unit || !unit.alive) {
        battle.queueIndex++;
        continue;
      }
      battle.activeId = unit.id;
      app.mode = 'move';
      app.pendingTargetId = null;
      app.inspectId = null;
      app.canUndo = false;
      const events = beginActivation(battle, unit);
      for (const e of events) presentEvent(e);
      if (checkBattleEnd(battle)) break;
      if (!unit.alive) { // burned to death at dawn
        battle.queueIndex++;
        await sleep(500);
        continue;
      }
      app.cursorTile = [unit.x, unit.y];
      if (unit.side === 'player') {
        app.phase = 'player';
        refreshRanges();
        app.hint = playerHint(unit);
        setStatus(`${unit.name}’s turn. ${app.hint}`);
        return;
      }
      app.phase = 'ai';
      refreshRanges();
      await sleep(520);
      if (app.screen !== 'battle' || battle.over) return;
      await runEnemyActivation(unit);
      if (checkBattleEnd(battle)) break;
      battle.queueIndex++;
      await sleep(260);
    }
    if (battle.over) await finishBattle();
  } finally {
    app.busy = false;
  }
}

async function runEnemyActivation(unit) {
  const battle = app.battle;
  const plan = planEnemyTurn(battle, unit);
  const dest = plan.path[plan.path.length - 1];
  unit.movedTiles = plan.path.length - 1;
  unit.x = dest[0];
  unit.y = dest[1];
  await animatePath(unit, plan.path);
  unit.moved = true;
  if (plan.action === 'attack') {
    const target = unitById(battle, plan.targetId);
    if (target && target.alive) await strike(unit, target);
    unit.acted = true;
  } else if (plan.action === 'skill') {
    await castSkill(unit, plan.aimX, plan.aimY);
    unit.acted = true;
  }
  refreshRanges();
}

async function strike(attacker, defender) {
  const battle = app.battle;
  const forecast = forecastAttack(battle, attacker, defender);
  const ranged = attacker.range[1] > 1;
  if (ranged) {
    if (attacker.cls === 'mage' || attacker.cls === 'boss') sfx.fire();
    else sfx.bow();
    await animateProjectile(attacker, defender,
      attacker.cls === 'mage' || attacker.cls === 'boss' ? '#ff9a3c' : '#f0e6cc');
  } else {
    sfx.swing();
    await animateLunge(attacker, defender);
  }
  const result = resolveStrike(battle, attacker, defender, forecast);
  presentStrike(attacker, defender, result, forecast);
  await sleep(420);
  // Counterattack.
  if (defender.alive && forecast.counter && !battle.over) {
    const counterForecast = forecastAttack(battle, defender, attacker);
    if (defender.range[1] > 1) {
      sfx.bow();
      await animateProjectile(defender, attacker, '#f0e6cc');
    } else {
      sfx.swing();
      await animateLunge(defender, attacker);
    }
    const counterResult = resolveStrike(battle, defender, attacker, counterForecast);
    presentStrike(defender, attacker, counterResult, counterForecast);
    await sleep(420);
  }
  checkBattleEnd(battle);
}

function presentStrike(attacker, defender, result, forecast) {
  if (!result.hit) {
    sfx.miss();
    floater(defender.x, defender.y, `MISS (${forecast.hit}%)`, '#cfd8e3', 17);
    return;
  }
  if (result.crit) sfx.crit();
  else sfx.hit();
  floater(defender.x, defender.y,
    result.crit ? `CRIT −${result.damage}` : `−${result.damage}`,
    result.crit ? '#ffd24c' : '#ff7a6b', result.crit ? 26 : 22);
  spawnParticles(defender.x, defender.y, result.crit ? '#ffd24c' : '#ff8a70', result.crit ? 26 : 16);
  if (result.killed) {
    sfx.fall();
    floater(defender.x, defender.y, 'FALLEN', '#ffffff', 19);
    spawnParticles(defender.x, defender.y, defender.side === 'player' ? '#2ec4b6' : '#e5484d', 34, 170);
  }
  void attacker;
}

function presentEvent(e) {
  if (e.kind === 'heal') {
    floater(e.unit.x, e.unit.y, `+${e.amount}`, '#7be382', 20);
    spawnParticles(e.unit.x, e.unit.y, '#7be382', 12, 70);
  } else if (e.kind === 'burn') {
    floater(e.unit.x, e.unit.y, '♨ −3', '#ff9a3c', 18);
    spawnParticles(e.unit.x, e.unit.y, '#ff8c3a', 14, 90);
  } else if (e.kind === 'guard') {
    floater(e.unit.x, e.unit.y, '⛨ +4 DEF', '#9fc7e8', 16);
  } else if (e.kind === 'hex') {
    floater(e.unit.x, e.unit.y, '☾ HEXED', '#9fd66b', 17);
    spawnParticles(e.unit.x, e.unit.y, '#9fd66b', 16, 80);
  } else if (e.kind === 'miss') {
    floater(e.unit.x, e.unit.y, 'MISS', '#cfd8e3', 16);
  } else if (e.kind === 'arrow' || e.kind === 'burn') {
    if (e.damage) floater(e.unit.x, e.unit.y, `−${e.damage}`, '#ff7a6b', 21);
  } else if (e.kind === 'gallop') {
    floater(e.unit.x, e.unit.y, 'GALLOP +3', '#ffd9a0', 17);
  }
}

async function castSkill(unit, tx, ty) {
  const battle = app.battle;
  if (unit.skill === 'nova' || unit.skill === 'volley') {
    if (unit.skill === 'nova') sfx.fire();
    else sfx.bow();
    await animateProjectile(unit, { x: tx, y: ty }, unit.skill === 'nova' ? '#ff9a3c' : '#f0e6cc');
    spawnParticles(tx, ty, unit.skill === 'nova' ? '#ff8c3a' : '#e8dcc0', 34, 190);
  } else if (unit.skill === 'mend') sfx.heal();
  else if (unit.skill === 'hex') sfx.hex();
  else if (unit.skill === 'shieldwall') sfx.guard();
  else if (unit.skill === 'gallop') sfx.gallop();
  const events = applySkill(battle, unit, tx, ty);
  for (const e of events) {
    presentEvent(e);
    if (e.killed) {
      sfx.fall();
      spawnParticles(e.unit.x, e.unit.y, '#e5484d', 30, 160);
    }
  }
  await sleep(480);
  checkBattleEnd(battle);
}

async function finishBattle() {
  const battle = app.battle;
  app.phase = 'over';
  app.resultStars = starRating(battle);
  if (battle.over === 'victory') {
    sfx.victory();
    const id = battle.map.id;
    if (app.resultStars > (app.stars[id] || 0)) {
      app.stars[id] = app.resultStars;
      try { localStorage.setItem('ashen-banner-stars', JSON.stringify(app.stars)); } catch { /* private mode */ }
    }
    showBanner('⚑ VICTORY', '', 1600);
    setStatus(`Victory in ${battle.round} rounds. ${app.resultStars} stars.`);
  } else {
    sfx.defeat();
    showBanner('☠ DEFEAT', '', 1600);
    setStatus('Defeat. The banner has fallen.');
  }
  refreshRanges();
  await sleep(1250);
  if (app.screen === 'battle') app.overlay = 'result';
}

async function endPlayerActivation() {
  const battle = app.battle;
  app.phase = 'anim';
  app.pendingTargetId = null;
  app.mode = 'move';
  battle.queueIndex++;
  await sleep(200);
  advance();
}

async function maybeAutoEnd(unit) {
  refreshRanges();
  if (app.battle.over) {
    app.phase = 'anim';
    await finishBattle();
    return true;
  }
  if (unit.moved && unit.acted) {
    await sleep(350);
    endPlayerActivation();
    return true;
  }
  app.phase = 'player';
  refreshRanges();
  app.hint = playerHint(unit);
  return false;
}

// ------------------------------------------------------------ player acts

async function playerMoveTo(node) {
  const battle = app.battle;
  const unit = activeUnit(battle);
  app.phase = 'anim';
  app.undoPos = [unit.x, unit.y];
  app.canUndo = true;
  unit.movedTiles = node.path.length - 1;
  unit.x = node.x;
  unit.y = node.y;
  app.pendingTargetId = null;
  await animatePath(unit, node.path);
  unit.moved = true;
  sfx.select();
  if (battle.map.seize && node.x === battle.map.seize[0] && node.y === battle.map.seize[1]) {
    battle.seizeWin = true;
    addLog(battle, `${unit.name} seizes the Ember Shrine!`);
    spawnParticles(node.x, node.y, '#ffd24c', 40, 200);
    checkBattleEnd(battle);
  }
  await maybeAutoEnd(unit);
}

async function playerAttack(target) {
  const unit = activeUnit(app.battle);
  app.phase = 'anim';
  app.pendingTargetId = null;
  app.canUndo = false;
  await strike(unit, target);
  unit.acted = true;
  await maybeAutoEnd(unit);
}

async function playerSkill(tx, ty) {
  const unit = activeUnit(app.battle);
  app.phase = 'anim';
  app.mode = 'move';
  app.pendingTargetId = null;
  await castSkill(unit, tx, ty);
  if (unit.skill === 'gallop') {
    // Gallop is a movement skill: it does not spend the action.
    app.canUndo = false;
    app.phase = 'player';
    refreshRanges();
    app.hint = `${unit.name} gallops! Move up to ${unit.move + unit.bonusMove} tiles, then strike.`;
    return;
  }
  unit.acted = true;
  app.canUndo = false;
  await maybeAutoEnd(unit);
}

function handleAction(action) {
  unlockAudio();
  if (action === 'mute') {
    app.muted = !isMuted();
    setMuted(app.muted);
    return;
  }
  if (action === 'help') { app.overlay = 'help'; sfx.select(); return; }
  if (action === 'closeOverlay' || action === 'resume') { app.overlay = null; sfx.select(); return; }
  if (action === 'pause') { if (app.screen === 'battle') app.overlay = 'pause'; return; }
  if (action === 'campaign') {
    app.screen = 'campaign';
    app.overlay = null;
    app.phase = 'menu';
    setMusic('map');
    setStatus('Campaign map. Choose a battle.');
    return;
  }
  if (action.startsWith('map:')) { startBattle(Number(action.slice(4))); return; }
  if (action.startsWith('difficulty:')) {
    app.difficulty = DIFFICULTIES.find((d) => d.id === action.slice(11)) || DIFFICULTIES[1];
    sfx.select();
    return;
  }
  if (action === 'restart') { startBattle(app.battle.mapIndex); return; }
  if (action === 'nextMap') { startBattle(Math.min(MAPS.length - 1, app.battle.mapIndex + 1)); return; }

  const battle = app.battle;
  if (!battle || app.phase !== 'player') return;
  const unit = activeUnit(battle);
  if (!unit || unit.side !== 'player') return;
  if (action === 'draught') {
    // Ember Draught: every hero carries one; drinking it is their action.
    if (!unit.draught || unit.acted || unit.hp >= unit.maxHp) { sfx.denied(); return; }
    unit.draught--;
    const healed = Math.min(12, unit.maxHp - unit.hp);
    unit.hp += healed;
    battle.stats.healed += healed;
    unit.acted = true;
    app.pendingTargetId = null;
    addLog(battle, `🧪 ${unit.name} drinks an Ember Draught (+${healed} HP).`);
    floater(unit.x, unit.y, `+${healed}`, '#7ad68a');
    sfx.heal();
    refreshRanges();
    app.hint = playerHint(unit);
    maybeAutoEnd(unit);
  } else if (action === 'endTurn') { sfx.turn(); endPlayerActivation(); }
  else if (action === 'undo' && app.canUndo && !unit.acted) {
    unit.x = app.undoPos[0];
    unit.y = app.undoPos[1];
    unit.px = unit.x;
    unit.py = unit.y;
    unit.moved = false;
    unit.movedTiles = 0;
    app.canUndo = false;
    app.pendingTargetId = null;
    refreshRanges();
    app.hint = playerHint(unit);
    sfx.select();
  } else if (action === 'attackMode') {
    app.mode = 'move';
    if (app.attackable.length) {
      const idx = app.attackable.findIndex((u) => u.id === app.pendingTargetId);
      const next = app.attackable[(idx + 1) % app.attackable.length];
      app.pendingTargetId = next.id;
      app.cursorTile = [next.x, next.y];
      refreshRanges();
      app.hint = `Targeting ${next.name}. Click again or press Enter to strike.`;
      sfx.select();
    }
  } else if (action === 'skillMode') {
    const skill = skillOf(unit);
    if (!skill || unit.acted || !skillReady(unit)) { sfx.denied(); return; }
    if (skill.target === 'self') {
      playerSkill(unit.x, unit.y);
    } else {
      app.mode = app.mode === 'skill' ? 'move' : 'skill';
      app.pendingTargetId = null;
      refreshRanges();
      app.hint = app.mode === 'skill'
        ? `✦ ${skill.name}: ${skill.text} Click a highlighted tile.`
        : playerHint(unit);
      sfx.select();
    }
  }
}

function clickTile(x, y) {
  const battle = app.battle;
  if (app.screen !== 'battle' || app.overlay || app.phase !== 'player') return;
  const unit = activeUnit(battle);
  if (!unit || unit.side !== 'player') return;
  app.cursorTile = [x, y];
  const occupant = unitAt(battle, x, y);

  if (app.mode === 'skill') {
    if (canAimSkillAt(battle, unit, x, y)) {
      playerSkill(x, y);
    } else {
      sfx.denied();
      app.hint = 'That tile is out of skill range. Esc cancels.';
    }
    refreshRanges();
    return;
  }

  if (occupant && occupant.side === 'enemy' && app.attackable.includes(occupant)) {
    if (app.pendingTargetId === occupant.id) {
      playerAttack(occupant);
    } else {
      app.pendingTargetId = occupant.id;
      app.inspectId = null;
      sfx.select();
      refreshRanges();
      app.hint = `Forecast vs ${occupant.name} — click again to strike, or pick another tile.`;
    }
    return;
  }
  if (occupant && occupant.id !== unit.id) {
    app.inspectId = occupant.id;
    app.pendingTargetId = null;
    sfx.select();
    refreshRanges();
    return;
  }
  const node = app.moveRange.get(key(x, y));
  if (node && !unit.moved && (x !== unit.x || y !== unit.y)) {
    playerMoveTo(node);
    return;
  }
  app.pendingTargetId = null;
  app.inspectId = null;
  if (!unit.moved && x >= 0 && x < COLS && y >= 0 && y < ROWS) {
    app.hint = 'Out of reach — blue tiles are where ' + unit.name + ' can move.';
    sfx.denied();
  }
  refreshRanges();
}

// ------------------------------------------------------------------ input

function canvasPos(event) {
  const rect = canvas.getBoundingClientRect();
  return [
    (event.clientX - rect.left) * (W / rect.width),
    (event.clientY - rect.top) * (H / rect.height),
  ];
}

canvas.addEventListener('mousemove', (event) => {
  const [x, y] = canvasPos(event);
  app.mouse = { x, y };
  if (app.screen === 'battle' && !app.overlay) {
    const [tx, ty] = pxToTile(x, y);
    if (tx !== app.cursorTile[0] || ty !== app.cursorTile[1]) {
      app.cursorTile = [tx, ty];
      if (app.phase === 'player') refreshRanges();
    }
  }
});

canvas.addEventListener('click', (event) => {
  unlockAudio();
  const [x, y] = canvasPos(event);
  app.mouse = { x, y };
  for (let i = app.buttons.length - 1; i >= 0; i--) {
    const b = app.buttons[i];
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
      handleAction(b.action);
      return;
    }
  }
  const [tx, ty] = pxToTile(x, y);
  if (tx >= 0 && tx < COLS && ty >= 0 && ty < ROWS) clickTile(tx, ty);
});

addEventListener('keydown', (event) => {
  unlockAudio();
  const k = event.key.toLowerCase();
  if (k === 'm') { handleAction('mute'); return; }
  if (k === 'h') { app.overlay = app.overlay === 'help' ? null : 'help'; return; }
  if (k === 'escape') {
    if (app.overlay) app.overlay = null;
    else if (app.mode === 'skill') { app.mode = 'move'; refreshRanges(); }
    else if (app.pendingTargetId) { app.pendingTargetId = null; refreshRanges(); }
    else if (app.screen === 'battle') app.overlay = 'pause';
    return;
  }
  if (app.screen === 'campaign') {
    if (k === '1' || k === '2' || k === '3' || k === '4') startBattle(Number(k) - 1);
    return;
  }
  if (app.overlay) {
    if (k === 'enter' || k === ' ') app.overlay = null;
    return;
  }
  const moves = {
    arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1],
    arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0],
  };
  if (moves[k]) {
    event.preventDefault();
    const [dx, dy] = moves[k];
    app.cursorTile = [
      Math.max(0, Math.min(COLS - 1, app.cursorTile[0] + dx)),
      Math.max(0, Math.min(ROWS - 1, app.cursorTile[1] + dy)),
    ];
    sfx.cursor();
    refreshRanges();
  } else if (k === 'enter' || k === ' ') {
    event.preventDefault();
    clickTile(app.cursorTile[0], app.cursorTile[1]);
  } else if (k === 'e') handleAction('endTurn');
  else if (k === 'u') handleAction('undo');
  else if (k === '1') handleAction('attackMode');
  else if (k === '2') handleAction('skillMode');
  else if (k === '3' || k === 'i') handleAction('draught');
  else if (k === 'p') app.overlay = 'pause';
});

// ------------------------------------------------------------------- loop

let lastTime = performance.now();
let framesDrawn = 0;
function loop(now) {
  const dt = Math.min(50, now - lastTime);
  lastTime = now;
  app.time = now;
  // Tweens
  for (const t of [...app.tweens]) {
    t.elapsed += dt;
    const k = Math.min(1, t.elapsed / Math.max(1, t.duration));
    t.update(k);
    if (k >= 1) {
      app.tweens = app.tweens.filter((x) => x !== t);
      t.resolve();
    }
  }
  for (const p of app.particles) {
    p.life -= dt;
    p.x += (p.vx * dt) / 1000;
    p.y += (p.vy * dt) / 1000;
    p.vy += (260 * dt) / 1000;
  }
  app.particles = app.particles.filter((p) => p.life > 0);
  for (const f of app.floaters) {
    f.life -= dt;
    f.y -= (34 * dt) / 1000;
  }
  app.floaters = app.floaters.filter((f) => f.life > 0);
  if (app.battle) {
    for (const u of app.battle.units) if (u.flash > 0) u.flash = Math.max(0, u.flash - dt / 320);
  }
  if (app.banner) {
    app.banner.ttl -= dt;
    if (app.banner.ttl <= 0) app.banner = null;
  }
  drawScene(ctx, app);
  framesDrawn++;
  if (shotName && framesDrawn === 4) window.__shotReady = true;
  requestAnimationFrame(loop);
}

// Boot: campaign map, or a staged screenshot scene (?shot=cover|skill|
// campaign|victory). Staging only arranges real game state; the render
// is the game's own.
if (shotName) {
  stageShot(app, shotName, { startBattle, refreshRanges, playerHint });
} else {
  setMusic('map');
  setStatus('Ashen Banner campaign map. Choose one of three battles, or press H for help.');
}
requestAnimationFrame(loop);

// Small debug/testing surface: lets automated checks drive the real game.
window.__tactics = {
  app,
  startBattle,
  snapshot() {
    const b = app.battle;
    if (!b) return { screen: app.screen };
    const active = activeUnit(b);
    return {
      screen: app.screen, overlay: app.overlay, phase: app.phase, mode: app.mode,
      map: b.map.id, round: b.round, over: b.over,
      active: active ? { name: active.name, side: active.side, x: active.x, y: active.y, hp: active.hp } : null,
      players: b.units.filter((u) => u.alive && u.side === 'player').length,
      enemies: b.units.filter((u) => u.alive && u.side === 'enemy').length,
      moveTiles: app.moveRange.size,
      attackable: app.attackable.map((u) => u.name),
      forecast: app.forecast ? { damage: app.forecast.damage, hit: app.forecast.hit } : null,
      log: [...b.log],
    };
  },
};
