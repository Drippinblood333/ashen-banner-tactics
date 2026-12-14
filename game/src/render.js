// All drawing: the battlefield (terrain, overlays, units), the turn-order
// queue, the sidebar with forecasts, and every menu screen. Units are
// vector silhouettes drawn in code — each class reads at a glance by its
// weapon, hat and stance; no image assets anywhere.

import { COLS, ROWS, MAPS, DIFFICULTIES } from './data.js';
import { tileHash } from './random.js';
import { terrainAt, terrainChar, key, skillOf, skillReady } from './rules.js';
import { activeUnit, unitById, living } from './state.js';

export const W = 1280;
export const H = 720;
export const BOARD_X = 16;
export const BOARD_Y = 72;
export const TILE = 62;
export const SIDE_X = 902;
export const SIDE_W = 362;

export const tileToPx = (x, y) => [BOARD_X + x * TILE, BOARD_Y + y * TILE];
export const pxToTile = (px, py) => [
  Math.floor((px - BOARD_X) / TILE),
  Math.floor((py - BOARD_Y) / TILE),
];

const INK = '#f3e9d2';
const DIM = '#b8a888';
const GOLD = '#e8b64c';
const PLAYER = '#2ec4b6';
const ENEMY = '#e5484d';

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function panel(ctx, x, y, w, h, fill = 'rgba(24,20,28,0.92)') {
  roundRect(ctx, x, y, w, h, 10);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = 'rgba(232,182,76,0.45)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

export function text(ctx, str, x, y, { size = 16, color = INK, bold = false, align = 'left', font = 'Georgia, serif' } = {}) {
  ctx.font = `${bold ? 'bold ' : ''}${size}px ${font}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

// A clickable canvas button. Registers itself in app.buttons each frame.
export function button(ctx, app, x, y, w, h, label, action, opts = {}) {
  const hovered = app.mouse.x >= x && app.mouse.x <= x + w && app.mouse.y >= y && app.mouse.y <= y + h;
  const disabled = !!opts.disabled;
  roundRect(ctx, x, y, w, h, 8);
  ctx.fillStyle = disabled ? 'rgba(70,64,72,0.85)'
    : opts.primary ? (hovered ? '#f2c65e' : GOLD)
    : hovered ? 'rgba(96,78,52,0.95)' : 'rgba(52,44,40,0.95)';
  ctx.fill();
  ctx.strokeStyle = disabled ? 'rgba(255,255,255,0.15)' : 'rgba(232,182,76,0.7)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  text(ctx, label, x + w / 2, y + h / 2 + 1, {
    size: opts.size || 16, bold: true, align: 'center',
    color: disabled ? '#8d8578' : opts.primary ? '#2a1e08' : INK,
    font: 'Verdana, sans-serif',
  });
  if (!disabled) app.buttons.push({ x, y, w, h, action });
  return hovered;
}

// ---------------------------------------------------------------- terrain

const TILE_COLORS = {
  '.': ['#8a7a52', '#7d6e49'],
  'f': ['#4d6338', '#43582f'],
  'h': ['#9a7c4e', '#8c6f43'],
  '~': ['#2e6f8e', '#28637f'],
  '=': ['#8a6844', '#7d5f3d'],
  'r': ['#7c7668', '#6e685c'],
  'm': ['#5d6644', '#525c3c'],
  'S': ['#a8895a', '#9a7c4e'],
  'F': ['#8d8578', '#7e776b'],
  '#': ['#4a4550', '#403b46'],
};

function drawTerrainTile(ctx, battle, x, y, time) {
  const [px, py] = tileToPx(x, y);
  const ch = terrainChar(battle, x, y);
  const colors = TILE_COLORS[ch];
  ctx.fillStyle = colors[(x + y) % 2];
  ctx.fillRect(px, py, TILE, TILE);
  const h1 = tileHash(x, y, battle.mapIndex + 1);
  const h2 = tileHash(x, y, battle.mapIndex + 7);
  const h3 = tileHash(x, y, battle.mapIndex + 13);

  // Ash speckle on every tile — the world burned recently.
  ctx.fillStyle = 'rgba(30,26,24,0.18)';
  for (let i = 0; i < 4; i++) {
    const sx = px + ((h1 * 97 + i * 23) % 1) * TILE;
    const sy = py + ((h2 * 89 + i * 31) % 1) * TILE;
    ctx.fillRect(sx, sy, 3, 2);
  }

  if (ch === '.') {
    ctx.strokeStyle = 'rgba(96,110,62,0.65)';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 5; i++) {
      const gx = px + 8 + ((h1 * 71 + i * 19) % 1) * (TILE - 16);
      const gy = py + 16 + ((h2 * 67 + i * 23) % 1) * (TILE - 22);
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.lineTo(gx - 2, gy - 6);
      ctx.moveTo(gx + 3, gy);
      ctx.lineTo(gx + 5, gy - 7);
      ctx.stroke();
    }
  } else if (ch === 'f') {
    for (const [ox, oy, s] of [[16, 34, 1], [38, 26, 1.25], [28, 46, 0.85]]) {
      ctx.fillStyle = '#3a2c1c';
      ctx.fillRect(px + ox - 2, py + oy, 4, 12 * s);
      ctx.fillStyle = '#2f4a26';
      ctx.beginPath();
      ctx.moveTo(px + ox, py + oy - 26 * s);
      ctx.lineTo(px + ox + 13 * s, py + oy + 4);
      ctx.lineTo(px + ox - 13 * s, py + oy + 4);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(232,120,60,0.75)'; // ember tips
      ctx.beginPath();
      ctx.arc(px + ox, py + oy - 24 * s, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (ch === 'h') {
    ctx.strokeStyle = 'rgba(70,50,26,0.55)';
    ctx.lineWidth = 2;
    for (const r of [10, 18, 26]) {
      ctx.beginPath();
      ctx.arc(px + TILE / 2, py + TILE + 6, r + 14, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,240,200,0.5)';
    ctx.beginPath();
    ctx.moveTo(px + 26, py + 14);
    ctx.lineTo(px + 36, py + 14);
    ctx.lineTo(px + 31, py + 6);
    ctx.closePath();
    ctx.fill();
  } else if (ch === '~') {
    ctx.strokeStyle = 'rgba(190,230,245,0.55)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const wy = py + 14 + i * 18;
      const off = Math.sin(time / 700 + x + i * 2) * 4;
      ctx.beginPath();
      ctx.moveTo(px + 8 + off, wy);
      ctx.quadraticCurveTo(px + 20 + off, wy - 5, px + 32 + off, wy);
      ctx.quadraticCurveTo(px + 44 + off, wy + 5, px + 54 + off, wy);
      ctx.stroke();
    }
  } else if (ch === '=') {
    ctx.fillStyle = '#6e5233';
    for (let i = 0; i < 4; i++) ctx.fillRect(px + 2, py + 6 + i * 15, TILE - 4, 10);
    ctx.fillStyle = 'rgba(40,28,16,0.8)';
    ctx.fillRect(px + 4, py + 2, 5, TILE - 4);
    ctx.fillRect(px + TILE - 9, py + 2, 5, TILE - 4);
  } else if (ch === 'r') {
    ctx.fillStyle = '#98917f';
    ctx.fillRect(px + 10, py + 16, 9, 34);
    ctx.fillRect(px + 40, py + 26, 9, 24);
    ctx.fillRect(px + 6, py + 10, 17, 7);
    ctx.fillRect(px + 36, py + 20, 17, 7);
    ctx.fillStyle = 'rgba(40,38,34,0.5)';
    ctx.fillRect(px + 22, py + 48, 18, 6);
  } else if (ch === 'm') {
    ctx.fillStyle = 'rgba(46,70,66,0.55)';
    ctx.beginPath();
    ctx.ellipse(px + 20 + h1 * 20, py + 24 + h2 * 16, 16, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#7a8a52';
    ctx.lineWidth = 2;
    for (let i = 0; i < 5; i++) {
      const rx = px + 10 + i * 11 + h3 * 4;
      ctx.beginPath();
      ctx.moveTo(rx, py + 52);
      ctx.quadraticCurveTo(rx + 3, py + 36, rx + (i % 2 ? 6 : -4), py + 28);
      ctx.stroke();
    }
  } else if (ch === 'S') {
    const glow = 0.65 + Math.sin(time / 450) * 0.25;
    ctx.fillStyle = `rgba(255,170,60,${glow})`;
    ctx.beginPath();
    ctx.arc(px + TILE / 2, py + TILE / 2, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(px + TILE / 2, py + TILE / 2, 20, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#5a4632';
    ctx.fillRect(px + 8, py + 8, 7, 18);
    ctx.fillRect(px + TILE - 15, py + 8, 7, 18);
    text(ctx, '✦', px + TILE / 2, py + TILE / 2, { size: 20, color: '#fff3d6', align: 'center' });
  } else if (ch === 'F') {
    ctx.fillStyle = '#6e685c';
    ctx.fillRect(px + 6, py + 6, TILE - 12, TILE - 12);
    ctx.fillStyle = '#8d8578';
    for (let i = 0; i < 4; i++) {
      ctx.fillRect(px + 8 + i * 13, py + 4, 8, 8);
      ctx.fillRect(px + 8 + i * 13, py + TILE - 12, 8, 8);
    }
    text(ctx, '⚑', px + TILE / 2, py + TILE / 2, { size: 24, color: GOLD, align: 'center' });
  } else if (ch === '#') {
    ctx.fillStyle = '#575260';
    ctx.beginPath();
    ctx.moveTo(px + 6, py + TILE - 6);
    ctx.lineTo(px + 16, py + 16);
    ctx.lineTo(px + 32, py + 6);
    ctx.lineTo(px + 48, py + 18);
    ctx.lineTo(px + TILE - 6, py + TILE - 6);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(20,18,24,0.6)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(px + 32, py + 6);
    ctx.lineTo(px + 30, py + TILE - 10);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(24,20,16,0.35)';
  ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
}

// ------------------------------------------------------------------ units

const CLASS_COLORS = {
  knight: '#3a6ea5', archer: '#4d7c4d', mage: '#8e44ad', cleric: '#d9c27a',
  rider: '#b5651d', raider: '#a03d2d', crossbow: '#6b5b3e', hexer: '#4a6741',
  brute: '#5d4a3a', captain: '#7a2e35', boss: '#3b2d4d',
};

// Draw one unit silhouette centred at (cx, cy), roughly `s` pixels tall.
// `flip` faces left. Used on the board, in the queue and on unit cards.
export function drawUnitFigure(ctx, unit, cx, cy, s, time = 0) {
  const color = CLASS_COLORS[unit.cls];
  const team = unit.side === 'player' ? PLAYER : ENEMY;
  const bob = Math.sin(time / 500 + unit.id * 1.7) * s * 0.015;
  cy += bob;
  ctx.save();
  ctx.translate(cx, cy);
  const u = s / 50; // unit scale: figures are designed on a 50px grid

  // Shadow + team ring
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(0, 22 * u, 17 * u, 6 * u, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = team;
  ctx.lineWidth = 2.5 * u;
  ctx.beginPath();
  ctx.ellipse(0, 22 * u, 17 * u, 6 * u, 0, 0, Math.PI * 2);
  ctx.stroke();

  const body = (w, h, robeColor) => {
    ctx.fillStyle = robeColor;
    ctx.beginPath();
    ctx.moveTo(-w * u, 20 * u);
    ctx.lineTo(-w * 0.62 * u, -6 * u);
    ctx.quadraticCurveTo(0, -12 * u, w * 0.62 * u, -6 * u);
    ctx.lineTo(w * u, 20 * u);
    ctx.closePath();
    ctx.fill();
  };
  const head = (skin = '#e8c39a') => {
    ctx.fillStyle = skin;
    ctx.beginPath();
    ctx.arc(0, -15 * u, 7.5 * u, 0, Math.PI * 2);
    ctx.fill();
  };
  const trim = () => {
    ctx.fillStyle = team;
    ctx.fillRect(-2.5 * u, -8 * u, 5 * u, 26 * u);
  };

  if (unit.cls === 'rider') {
    // Horse first, rider above.
    ctx.fillStyle = '#6b4a2f';
    ctx.beginPath();
    ctx.ellipse(-2 * u, 8 * u, 19 * u, 9 * u, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath(); // neck + head
    ctx.moveTo(10 * u, 2 * u);
    ctx.lineTo(20 * u, -12 * u);
    ctx.lineTo(26 * u, -8 * u);
    ctx.lineTo(16 * u, 8 * u);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#54382a';
    ctx.lineWidth = 3.5 * u;
    for (const lx of [-14, -6, 6, 13]) {
      ctx.beginPath();
      ctx.moveTo(lx * u, 14 * u);
      ctx.lineTo((lx + (lx > 0 ? 3 : -3)) * u, 24 * u);
      ctx.stroke();
    }
    ctx.strokeStyle = '#3a2c1c'; // tail
    ctx.beginPath();
    ctx.moveTo(-20 * u, 4 * u);
    ctx.quadraticCurveTo(-26 * u, 12 * u, -23 * u, 20 * u);
    ctx.stroke();
    body(9, 0, color);
    trim();
    head();
    ctx.fillStyle = '#c9ccd4'; // helm
    ctx.beginPath();
    ctx.arc(0, -17 * u, 8 * u, Math.PI, 0);
    ctx.fill();
    ctx.strokeStyle = '#d8b25c'; // lance
    ctx.lineWidth = 3 * u;
    ctx.beginPath();
    ctx.moveTo(6 * u, 2 * u);
    ctx.lineTo(26 * u, -16 * u);
    ctx.stroke();
    ctx.fillStyle = team; // pennant
    ctx.beginPath();
    ctx.moveTo(24 * u, -15 * u);
    ctx.lineTo(15 * u, -12 * u);
    ctx.lineTo(23 * u, -9 * u);
    ctx.closePath();
    ctx.fill();
  } else if (unit.cls === 'brute') {
    body(17, 0, color);
    ctx.fillStyle = '#c9a37e';
    ctx.beginPath(); // huge arms
    ctx.ellipse(-16 * u, 4 * u, 6 * u, 13 * u, 0.4, 0, Math.PI * 2);
    ctx.ellipse(16 * u, 4 * u, 6 * u, 13 * u, -0.4, 0, Math.PI * 2);
    ctx.fill();
    head('#c9a37e');
    ctx.fillStyle = '#2c2620'; // brow + jaw
    ctx.fillRect(-7 * u, -18 * u, 14 * u, 4 * u);
    ctx.strokeStyle = '#4a3a28'; // maul
    ctx.lineWidth = 4 * u;
    ctx.beginPath();
    ctx.moveTo(14 * u, 8 * u);
    ctx.lineTo(24 * u, -12 * u);
    ctx.stroke();
    ctx.fillStyle = '#6e685c';
    ctx.fillRect(17 * u, -22 * u, 15 * u, 12 * u);
  } else {
    body(unit.cls === 'knight' || unit.cls === 'captain' ? 13 : 11, 0, color);
    trim();
    head(unit.cls === 'hexer' || unit.cls === 'boss' ? '#cbb8a0' : '#e8c39a');

    if (unit.cls === 'knight' || unit.cls === 'captain') {
      ctx.fillStyle = '#c9ccd4'; // great helm
      ctx.beginPath();
      ctx.arc(0, -16 * u, 8.5 * u, Math.PI, 0);
      ctx.fill();
      ctx.fillRect(-8.5 * u, -16 * u, 17 * u, 5 * u);
      ctx.fillStyle = team; // plume
      ctx.beginPath();
      ctx.moveTo(0, -25 * u);
      ctx.quadraticCurveTo(-12 * u, -22 * u, -13 * u, -13 * u);
      ctx.quadraticCurveTo(-5 * u, -18 * u, 0, -19 * u);
      ctx.closePath();
      ctx.fill();
      // Tower shield with banner mark
      ctx.fillStyle = '#8f97a3';
      ctx.beginPath();
      ctx.moveTo(-20 * u, -6 * u);
      ctx.lineTo(-8 * u, -6 * u);
      ctx.lineTo(-8 * u, 12 * u);
      ctx.lineTo(-14 * u, 20 * u);
      ctx.lineTo(-20 * u, 12 * u);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = team;
      ctx.fillRect(-15.5 * u, -3 * u, 3 * u, 16 * u);
      // Sword raised
      ctx.strokeStyle = '#e8ecf2';
      ctx.lineWidth = 3.5 * u;
      ctx.beginPath();
      ctx.moveTo(10 * u, 0);
      ctx.lineTo(20 * u, -18 * u);
      ctx.stroke();
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = 3 * u;
      ctx.beginPath();
      ctx.moveTo(6 * u, -3 * u);
      ctx.lineTo(13 * u, 3 * u);
      ctx.stroke();
    } else if (unit.cls === 'archer' || unit.cls === 'crossbow') {
      ctx.fillStyle = unit.cls === 'archer' ? '#37543a' : '#4d4230'; // hood
      ctx.beginPath();
      ctx.arc(0, -16 * u, 9 * u, Math.PI * 0.95, Math.PI * 2.05);
      ctx.lineTo(8 * u, -6 * u);
      ctx.lineTo(-8 * u, -6 * u);
      ctx.closePath();
      ctx.fill();
      if (unit.cls === 'archer') {
        ctx.strokeStyle = '#7a5a34'; // longbow
        ctx.lineWidth = 3 * u;
        ctx.beginPath();
        ctx.arc(13 * u, -2 * u, 17 * u, -1.25, 1.25);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(240,240,230,0.85)';
        ctx.lineWidth = 1.2 * u;
        const bx = 13 * u + Math.cos(1.25) * 17 * u;
        const by = Math.sin(1.25) * 17 * u;
        ctx.beginPath();
        ctx.moveTo(bx, -by);
        ctx.lineTo(bx, by);
        ctx.stroke();
        ctx.strokeStyle = '#d8c9a0'; // nocked arrow
        ctx.lineWidth = 2 * u;
        ctx.beginPath();
        ctx.moveTo(2 * u, -2 * u);
        ctx.lineTo(24 * u, -2 * u);
        ctx.stroke();
      } else {
        ctx.fillStyle = '#5a4632'; // crossbow held level
        ctx.fillRect(2 * u, -4 * u, 20 * u, 4 * u);
        ctx.strokeStyle = '#7a5a34';
        ctx.lineWidth = 3 * u;
        ctx.beginPath();
        ctx.arc(20 * u, -2 * u, 11 * u, -1.2, 1.2);
        ctx.stroke();
      }
    } else if (unit.cls === 'mage' || unit.cls === 'boss') {
      ctx.fillStyle = unit.cls === 'mage' ? '#5e3370' : '#2c2138'; // tall hat
      ctx.beginPath();
      ctx.moveTo(-11 * u, -19 * u);
      ctx.lineTo(11 * u, -19 * u);
      ctx.lineTo(2 * u, -38 * u);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = GOLD;
      ctx.fillRect(-11 * u, -20 * u, 22 * u, 3 * u);
      ctx.strokeStyle = '#5a4632'; // staff
      ctx.lineWidth = 3 * u;
      ctx.beginPath();
      ctx.moveTo(13 * u, 20 * u);
      ctx.lineTo(16 * u, -18 * u);
      ctx.stroke();
      const glow = 0.7 + Math.sin(time / 300 + unit.id) * 0.3;
      ctx.fillStyle = `rgba(255,140,50,${glow})`; // ember orb
      ctx.beginPath();
      ctx.arc(16 * u, -22 * u, 6 * u, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffe9b0';
      ctx.beginPath();
      ctx.arc(16 * u, -22 * u, 2.6 * u, 0, Math.PI * 2);
      ctx.fill();
      if (unit.cls === 'boss') { // tattered cape
        ctx.fillStyle = 'rgba(60,30,50,0.85)';
        ctx.beginPath();
        ctx.moveTo(-11 * u, -8 * u);
        ctx.lineTo(-20 * u, 20 * u);
        ctx.lineTo(-12 * u, 16 * u);
        ctx.lineTo(-9 * u, 20 * u);
        ctx.closePath();
        ctx.fill();
      }
    } else if (unit.cls === 'cleric') {
      ctx.fillStyle = '#f0e6cc'; // veil
      ctx.beginPath();
      ctx.arc(0, -16 * u, 9.5 * u, Math.PI, 0);
      ctx.lineTo(10 * u, 2 * u);
      ctx.lineTo(6 * u, 2 * u);
      ctx.lineTo(6 * u, -12 * u);
      ctx.lineTo(-6 * u, -12 * u);
      ctx.lineTo(-6 * u, 2 * u);
      ctx.lineTo(-10 * u, 2 * u);
      ctx.closePath();
      ctx.fill();
      text(ctx, '✦', 0, 6 * u, { size: 15 * u, color: GOLD, align: 'center' });
      ctx.strokeStyle = '#8a6844'; // bell mace
      ctx.lineWidth = 3 * u;
      ctx.beginPath();
      ctx.moveTo(10 * u, 4 * u);
      ctx.lineTo(17 * u, -10 * u);
      ctx.stroke();
      ctx.fillStyle = GOLD;
      ctx.beginPath();
      ctx.arc(18 * u, -13 * u, 5 * u, 0, Math.PI * 2);
      ctx.fill();
    } else if (unit.cls === 'hexer') {
      ctx.fillStyle = '#33402c'; // ragged hood + mask
      ctx.beginPath();
      ctx.moveTo(-10 * u, -8 * u);
      ctx.quadraticCurveTo(-9 * u, -26 * u, 0, -27 * u);
      ctx.quadraticCurveTo(9 * u, -26 * u, 10 * u, -8 * u);
      ctx.lineTo(5 * u, -13 * u);
      ctx.lineTo(-5 * u, -13 * u);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#d8cfb8'; // bone mask
      ctx.beginPath();
      ctx.ellipse(0, -15 * u, 6 * u, 7.5 * u, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1c1a16';
      ctx.beginPath();
      ctx.arc(-2.5 * u, -17 * u, 1.6 * u, 0, Math.PI * 2);
      ctx.arc(2.5 * u, -17 * u, 1.6 * u, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#4a3a28'; // crooked charm-stick
      ctx.lineWidth = 3 * u;
      ctx.beginPath();
      ctx.moveTo(11 * u, 18 * u);
      ctx.quadraticCurveTo(15 * u, 0, 12 * u, -14 * u);
      ctx.stroke();
      ctx.fillStyle = '#9fd66b';
      ctx.beginPath();
      ctx.arc(12 * u, -16 * u, 3.4 * u, 0, Math.PI * 2);
      ctx.fill();
    } else { // raider
      ctx.fillStyle = '#3a3f47'; // spiked cap
      ctx.beginPath();
      ctx.arc(0, -17 * u, 8.5 * u, Math.PI, 0);
      ctx.fill();
      for (const sx of [-6, 0, 6]) {
        ctx.beginPath();
        ctx.moveTo((sx - 2) * u, -22 * u);
        ctx.lineTo(sx * u, -29 * u);
        ctx.lineTo((sx + 2) * u, -22 * u);
        ctx.closePath();
        ctx.fill();
      }
      ctx.strokeStyle = '#6e5233'; // axe haft
      ctx.lineWidth = 3.5 * u;
      ctx.beginPath();
      ctx.moveTo(9 * u, 8 * u);
      ctx.lineTo(19 * u, -14 * u);
      ctx.stroke();
      ctx.fillStyle = '#b9bec8'; // axe head
      ctx.beginPath();
      ctx.moveTo(19 * u, -16 * u);
      ctx.quadraticCurveTo(28 * u, -12 * u, 26 * u, -2 * u);
      ctx.quadraticCurveTo(21 * u, -6 * u, 18 * u, -6 * u);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawUnitOnBoard(ctx, app, unit, time) {
  const [px, py] = tileToPx(unit.px, unit.py);
  const cx = px + TILE / 2 + unit.lungeX * TILE;
  const cy = py + TILE / 2 + 4 + unit.lungeY * TILE;
  const battle = app.battle;
  const isActive = battle.activeId === unit.id && !battle.over;

  if (isActive) {
    const pulse = 0.55 + Math.sin(time / 280) * 0.3;
    ctx.strokeStyle = `rgba(255,215,110,${pulse})`;
    ctx.lineWidth = 3;
    roundRect(ctx, px + 3, py + 3, TILE - 6, TILE - 6, 8);
    ctx.stroke();
    text(ctx, '▼', cx, py - 2, { size: 15, color: GOLD, align: 'center', bold: true });
  }
  if (app.pendingTargetId === unit.id) {
    ctx.strokeStyle = '#ff5a5a';
    ctx.lineWidth = 3;
    roundRect(ctx, px + 2, py + 2, TILE - 4, TILE - 4, 8);
    ctx.stroke();
  }
  if (app.inspectId === unit.id && !isActive) {
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 2;
    roundRect(ctx, px + 4, py + 4, TILE - 8, TILE - 8, 8);
    ctx.stroke();
  }

  ctx.save();
  if (unit.flash > 0) ctx.globalAlpha = 0.45 + 0.55 * (1 - unit.flash);
  drawUnitFigure(ctx, unit, cx, cy, 56, time);
  ctx.restore();
  if (unit.flash > 0) {
    ctx.fillStyle = `rgba(255,70,60,${unit.flash * 0.35})`;
    roundRect(ctx, px + 6, py + 6, TILE - 12, TILE - 12, 8);
    ctx.fill();
  }

  // HP bar with numbers — readable at screenshot size.
  const bw = 46;
  const bx = cx - bw / 2;
  const by = py + TILE - 13;
  ctx.fillStyle = 'rgba(12,10,14,0.85)';
  roundRect(ctx, bx - 2, by - 2, bw + 4, 11, 4);
  ctx.fill();
  const frac = Math.max(0, unit.hp / unit.maxHp);
  ctx.fillStyle = frac > 0.5 ? '#57c84d' : frac > 0.25 ? '#e8b64c' : '#e5484d';
  if (frac > 0) {
    roundRect(ctx, bx, by, bw * frac, 7, 3);
    ctx.fill();
  }
  text(ctx, `${unit.hp}`, cx, by + 3.5, {
    size: 10, bold: true, align: 'center', color: '#fff', font: 'Verdana, sans-serif',
  });

  // Status pips
  let pipX = px + 8;
  const pip = (label, color) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(pipX, py + 10, 8, 0, Math.PI * 2);
    ctx.fill();
    text(ctx, label, pipX, py + 10, { size: 10, bold: true, align: 'center', color: '#14101a', font: 'Verdana, sans-serif' });
    pipX += 18;
  };
  if (unit.burning > 0) pip('♨', '#ff8c3a');
  if (unit.hexed > 0) pip('☾', '#9fd66b');
  if (unit.guard > 0) pip('⛨', '#9fc7e8');
}

// ------------------------------------------------------------------ board

function drawOverlays(ctx, app, time) {
  const battle = app.battle;
  const active = activeUnit(battle);
  const tileFill = (x, y, fill, stroke) => {
    const [px, py] = tileToPx(x, y);
    ctx.fillStyle = fill;
    ctx.fillRect(px + 1, py + 1, TILE - 2, TILE - 2);
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 2;
      ctx.strokeRect(px + 2, py + 2, TILE - 4, TILE - 4);
    }
  };

  if (app.mode === 'skill' && app.skillAim) {
    for (const [x, y] of app.skillAim.area) tileFill(x, y, 'rgba(190,90,255,0.42)', 'rgba(220,160,255,0.9)');
  }
  if (active && active.side === 'player' && app.phase === 'player') {
    if (!active.moved && app.mode !== 'skill') {
      for (const node of app.moveRange.values()) {
        if (node.x === active.x && node.y === active.y) continue;
        tileFill(node.x, node.y, 'rgba(70,150,255,0.34)');
      }
    }
    if (!active.acted && app.mode !== 'skill') {
      for (const target of app.attackable) {
        tileFill(target.x, target.y, 'rgba(255,70,60,0.30)', 'rgba(255,110,100,0.95)');
        const [px, py] = tileToPx(target.x, target.y);
        text(ctx, '⚔', px + TILE - 11, py + 11, { size: 15, color: '#ffd9d6', align: 'center' });
      }
    }
    if (app.mode === 'skill' && app.skillTiles) {
      for (const [x, y] of app.skillTiles) tileFill(x, y, 'rgba(190,90,255,0.20)');
    }
    // Path preview to the hovered / cursor tile.
    const dest = app.pathPreview;
    if (dest && dest.path.length > 1) {
      ctx.strokeStyle = 'rgba(255,240,190,0.95)';
      ctx.lineWidth = 3;
      ctx.setLineDash([2, 7]);
      ctx.lineCap = 'round';
      ctx.beginPath();
      dest.path.forEach(([x, y], i) => {
        const [px, py] = tileToPx(x, y);
        if (i === 0) ctx.moveTo(px + TILE / 2, py + TILE / 2);
        else ctx.lineTo(px + TILE / 2, py + TILE / 2);
      });
      ctx.stroke();
      ctx.setLineDash([]);
      const [lx, ly] = dest.path[dest.path.length - 1];
      const [px, py] = tileToPx(lx, ly);
      ctx.fillStyle = 'rgba(20,16,10,0.88)';
      roundRect(ctx, px + TILE - 30, py + 2, 28, 17, 5);
      ctx.fill();
      text(ctx, `${dest.cost}▸`, px + TILE - 16, py + 10.5, {
        size: 11, bold: true, align: 'center', color: '#ffe9b0', font: 'Verdana, sans-serif',
      });
    }
  }
  // Cursor / hover frame
  const [hx, hy] = app.cursorTile;
  if (hx >= 0 && hx < COLS && hy >= 0 && hy < ROWS && app.screen === 'battle') {
    const [px, py] = tileToPx(hx, hy);
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 2;
    ctx.strokeRect(px + 1.5, py + 1.5, TILE - 3, TILE - 3);
  }
  void time;
}

function drawQueue(ctx, app) {
  const battle = app.battle;
  text(ctx, 'TURN ORDER', 468, 16, { size: 11, bold: true, color: DIM, align: 'center', font: 'Verdana, sans-serif' });
  const ids = battle.queue.slice(battle.queueIndex).concat(battle.queue.slice(0, battle.queueIndex));
  const shown = ids.map((id) => unitById(battle, id)).filter((u) => u && u.alive).slice(0, 13);
  const chip = 40;
  const totalW = shown.length * chip;
  let x = 468 - totalW / 2;
  shown.forEach((unit, i) => {
    const isActive = i === 0 && !battle.over;
    roundRect(ctx, x + 1, 24, chip - 2, 38, 7);
    ctx.fillStyle = isActive ? 'rgba(232,182,76,0.92)'
      : unit.side === 'player' ? 'rgba(30,90,86,0.92)' : 'rgba(105,38,42,0.92)';
    ctx.fill();
    ctx.strokeStyle = isActive ? '#fff0c0' : 'rgba(255,255,255,0.25)';
    ctx.lineWidth = isActive ? 2.5 : 1;
    ctx.stroke();
    drawUnitFigure(ctx, unit, x + chip / 2, 40, 30, 0);
    // mini hp
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(x + 5, 56, chip - 10, 4);
    ctx.fillStyle = '#57c84d';
    ctx.fillRect(x + 5, 56, (chip - 10) * Math.max(0, unit.hp / unit.maxHp), 4);
    x += chip;
  });
}

function drawTopBar(ctx, app) {
  const battle = app.battle;
  ctx.fillStyle = '#1b1620';
  ctx.fillRect(0, 0, W, 66);
  ctx.fillStyle = GOLD;
  ctx.fillRect(0, 66, W, 2);
  text(ctx, 'ASHEN BANNER', 18, 24, { size: 23, bold: true, color: GOLD });
  text(ctx, battle.map.name, 18, 48, { size: 14, color: INK });
  drawQueue(ctx, app);
  text(ctx, `ROUND ${battle.round}`, 742, 24, { size: 19, bold: true, color: INK, font: 'Verdana, sans-serif' });
  const foes = living(battle, 'enemy').length;
  const ours = living(battle, 'player').length;
  text(ctx, `⚑ ${ours}  vs  ⚔ ${foes}`, 742, 48, { size: 14, color: DIM, font: 'Verdana, sans-serif' });
  button(ctx, app, 872, 12, 92, 42, app.muted ? '🔇 Muted' : '🔊 Sound', 'mute', { size: 14 });
  button(ctx, app, 972, 12, 92, 42, '? Help', 'help', { size: 14 });
  button(ctx, app, 1072, 12, 92, 42, '❚❚ Pause', 'pause', { size: 14 });
  button(ctx, app, 1172, 12, 92, 42, '☰ Maps', 'campaign', { size: 14 });
}

// ---------------------------------------------------------------- sidebar

function wrapText(ctx, str, x, y, maxWidth, lineHeight, opts = {}) {
  const words = str.split(' ');
  let line = '';
  let cy = y;
  for (const word of words) {
    const testLine = line ? `${line} ${word}` : word;
    ctx.font = `${opts.bold ? 'bold ' : ''}${opts.size || 14}px ${opts.font || 'Georgia, serif'}`;
    if (ctx.measureText(testLine).width > maxWidth && line) {
      text(ctx, line, x, cy, opts);
      line = word;
      cy += lineHeight;
    } else line = testLine;
  }
  if (line) text(ctx, line, x, cy, opts);
  return cy + lineHeight;
}

function statChip(ctx, x, y, label, value) {
  roundRect(ctx, x, y, 78, 34, 6);
  ctx.fillStyle = 'rgba(255,255,255,0.07)';
  ctx.fill();
  text(ctx, label, x + 39, y + 10, { size: 10, bold: true, color: DIM, align: 'center', font: 'Verdana, sans-serif' });
  text(ctx, value, x + 39, y + 24, { size: 15, bold: true, align: 'center', font: 'Verdana, sans-serif' });
}

function drawUnitCard(ctx, app, unit, y, heading) {
  panel(ctx, SIDE_X, y, SIDE_W, 196);
  text(ctx, heading, SIDE_X + 14, y + 18, { size: 11, bold: true, color: GOLD, font: 'Verdana, sans-serif' });
  drawUnitFigure(ctx, unit, SIDE_X + 40, y + 64, 62, app.time);
  text(ctx, unit.name, SIDE_X + 88, y + 44, { size: 21, bold: true });
  text(ctx, `${unit.title} · ${unit.weapon}`, SIDE_X + 88, y + 66, { size: 13, color: DIM });
  const status = [
    unit.burning > 0 ? '♨ Burning' : '',
    unit.hexed > 0 ? '☾ Hexed' : '',
    unit.guard > 0 ? '⛨ Guarded' : '',
  ].filter(Boolean).join('  ');
  if (status) text(ctx, status, SIDE_X + 88, y + 86, { size: 13, color: '#ffb37a' });
  // HP bar
  const bx = SIDE_X + 14;
  const bw = SIDE_W - 28;
  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  roundRect(ctx, bx, y + 104, bw, 16, 5);
  ctx.fill();
  const frac = Math.max(0, unit.hp / unit.maxHp);
  ctx.fillStyle = frac > 0.5 ? '#57c84d' : frac > 0.25 ? '#e8b64c' : '#e5484d';
  if (frac > 0) { roundRect(ctx, bx, y + 104, bw * frac, 16, 5); ctx.fill(); }
  text(ctx, `HP ${unit.hp} / ${unit.maxHp}`, SIDE_X + SIDE_W / 2, y + 112, {
    size: 12, bold: true, align: 'center', color: '#fff', font: 'Verdana, sans-serif',
  });
  const range = unit.range[0] === unit.range[1] ? `${unit.range[0]}` : `${unit.range[0]}–${unit.range[1]}`;
  statChip(ctx, SIDE_X + 14, y + 128, 'ATK', `${unit.atk + unit.might}`);
  statChip(ctx, SIDE_X + 98, y + 128, 'DEF', `${unit.def}`);
  statChip(ctx, SIDE_X + 182, y + 128, 'MOVE', `${unit.move + unit.bonusMove}`);
  statChip(ctx, SIDE_X + 266, y + 128, 'RANGE', range);
  const skill = skillOf(unit);
  if (skill) {
    const ready = skillReady(unit);
    text(ctx, `✦ ${skill.name}${ready ? '' : ` (ready in ${unit.cooldown})`}`,
      SIDE_X + 14, y + 178, { size: 14, bold: true, color: ready ? '#d9a7ff' : DIM });
  }
  if (unit.side === 'player') {
    text(ctx, unit.draught ? '🧪 Ember Draught ready' : '🧪 Draught spent',
      SIDE_X + SIDE_W - 14, y + 178, { size: 13, bold: true, align: 'right', color: unit.draught ? '#7ad68a' : DIM });
  }
  return y + 204;
}

function drawForecast(ctx, app, y) {
  const f = app.forecast;
  if (!f) return y;
  panel(ctx, SIDE_X, y, SIDE_W, f.counter ? 118 : 92, 'rgba(52,24,26,0.95)');
  text(ctx, '⚔  ATTACK FORECAST', SIDE_X + 14, y + 17, { size: 12, bold: true, color: '#ffb3ab', font: 'Verdana, sans-serif' });
  text(ctx, `${f.attacker.name}  →  ${f.defender.name}`, SIDE_X + 14, y + 40, { size: 16, bold: true });
  text(ctx, `${f.damage} dmg`, SIDE_X + SIDE_W - 14, y + 40, {
    size: 20, bold: true, align: 'right', color: '#ffd9d6', font: 'Verdana, sans-serif',
  });
  const bits = [`${f.hit}% hit`, `${f.crit}% crit ×1.5`];
  if (f.charge) bits.push('charge +3');
  if (f.kills) bits.push('LETHAL ☠');
  text(ctx, bits.join('   ·   '), SIDE_X + 14, y + 64, { size: 14, color: INK, font: 'Verdana, sans-serif' });
  if (f.counter) {
    text(ctx, `Counter: ${f.counter.damage} dmg at ${f.counter.hit}%${f.counter.kills ? ' — LETHAL ☠' : ''}`,
      SIDE_X + 14, y + 88, { size: 14, color: '#ffb37a', font: 'Verdana, sans-serif' });
  }
  text(ctx, 'Click the target again (or Enter) to strike', SIDE_X + 14, y + (f.counter ? 108 : 82) - 2,
    { size: 12, color: DIM });
  return y + (f.counter ? 126 : 100);
}

function drawSidebar(ctx, app) {
  const battle = app.battle;
  ctx.fillStyle = '#241c26';
  ctx.fillRect(892, 68, W - 892, H - 68);
  let y = 76;
  panel(ctx, SIDE_X, y, SIDE_W, 52, 'rgba(40,32,30,0.95)');
  text(ctx, '🎯 OBJECTIVE', SIDE_X + 14, y + 15, { size: 11, bold: true, color: GOLD, font: 'Verdana, sans-serif' });
  text(ctx, battle.map.objective, SIDE_X + 14, y + 36, { size: 16, bold: true });
  y += 60;

  const active = activeUnit(battle);
  const inspected = app.inspectId ? unitById(battle, app.inspectId) : null;
  const shown = (inspected && inspected.alive && (!active || inspected.id !== active.id))
    ? inspected : active;
  if (shown) {
    const heading = battle.over ? 'BATTLE OVER'
      : shown === active
        ? (shown.side === 'player' ? '▶ YOUR MOVE' : '▶ ENEMY TURN')
        : 'INSPECTING (click empty ground to clear)';
    y = drawUnitCard(ctx, app, shown, y, heading);
  }

  y = drawForecast(ctx, app, y);

  // Action buttons for the active player unit.
  if (active && active.side === 'player' && app.phase === 'player' && !battle.over) {
    const skill = skillOf(active);
    const bw = (SIDE_W - 16) / 2;
    button(ctx, app, SIDE_X, y, bw, 44,
      active.acted ? '⚔ Attacked' : `⚔ Attack (${app.attackable.length})`,
      'attackMode', { disabled: active.acted || app.attackable.length === 0, size: 15 });
    button(ctx, app, SIDE_X + bw + 16, y, bw, 44,
      skill ? `✦ ${skill.name}` : '✦ No skill',
      'skillMode', { disabled: !skill || active.acted || !skillReady(active), size: 15 });
    y += 52;
    button(ctx, app, SIDE_X, y, bw, 40, '↩ Undo move (U)', 'undo',
      { disabled: !app.canUndo, size: 14 });
    button(ctx, app, SIDE_X + bw + 16, y, bw, 40,
      active.draught ? '🧪 Draught +12 (3)' : '🧪 Draught spent',
      'draught', { disabled: !active.draught || active.acted || active.hp >= active.maxHp, size: 14 });
    y += 48;
    button(ctx, app, SIDE_X, y, SIDE_W, 40, '⏭ End turn (E)', 'endTurn',
      { primary: true, size: 15 });
    y += 48;
    if (app.mode === 'skill' && skill) {
      y = wrapText(ctx, `✦ ${skill.name}: ${skill.text} Click a highlighted tile. Esc cancels.`,
        SIDE_X + 2, y + 8, SIDE_W - 4, 19, { size: 13.5, color: '#e3c8ff' }) + 2;
    } else if (app.hint) {
      y = wrapText(ctx, app.hint, SIDE_X + 2, y + 8, SIDE_W - 4, 19, { size: 13.5, color: DIM }) + 2;
    }
  } else if (active && active.side === 'enemy' && !battle.over) {
    text(ctx, `${active.name} is moving…`, SIDE_X + 2, y + 14, { size: 15, color: '#ffb3ab' });
    y += 34;
  }

  // Hovered terrain
  const [hx, hy] = app.cursorTile;
  if (hx >= 0 && hx < COLS && hy >= 0 && hy < ROWS) {
    const t = terrainAt(battle, hx, hy);
    const bits = [];
    if (t.cost === Infinity) bits.push('impassable');
    else bits.push(`move cost ${t.cost}`);
    if (t.def) bits.push(`+${t.def} DEF`);
    if (t.eva) bits.push(`${t.eva > 0 ? '−' : '+'}${Math.abs(t.eva)}% to be hit`);
    if (t.high) bits.push('high ground +10% hit');
    if (t.shrine || t.fort) bits.push('heals 6 HP');
    if (y < H - 122) {
      text(ctx, `⌖ ${t.name} — ${bits.join(' · ')}`, SIDE_X + 2, y + 10,
        { size: 13, color: '#cfe3c0' });
    }
  }

  // Banner roster strip when the sidebar has room (no forecast shown).
  if (y < H - 205) {
    const ry = H - 192;
    panel(ctx, SIDE_X, ry, SIDE_W, 88, 'rgba(24,30,32,0.92)');
    text(ctx, '⚑ THE BANNER', SIDE_X + 12, ry + 14, { size: 10, bold: true, color: DIM, font: 'Verdana, sans-serif' });
    battle.units.filter((u) => u.side === 'player').forEach((hero, i) => {
      const hx = SIDE_X + 38 + i * 70;
      ctx.save();
      if (!hero.alive) ctx.globalAlpha = 0.3;
      drawUnitFigure(ctx, hero, hx, ry + 48, 40, app.time);
      ctx.restore();
      text(ctx, hero.alive ? `${hero.hp}/${hero.maxHp}` : 'fallen', hx, ry + 78,
        { size: 10.5, bold: true, align: 'center', color: hero.alive ? INK : '#ff8a80', font: 'Verdana, sans-serif' });
    });
  }

  // Event log pinned to the bottom.
  const logY = H - 96;
  panel(ctx, SIDE_X, logY, SIDE_W, 88, 'rgba(18,14,20,0.92)');
  text(ctx, 'BATTLE LOG', SIDE_X + 12, logY + 14, { size: 10, bold: true, color: DIM, font: 'Verdana, sans-serif' });
  battle.log.slice(0, 4).forEach((line, i) => {
    text(ctx, `· ${line}`, SIDE_X + 12, logY + 33 + i * 15, { size: 12.5, color: i === 0 ? INK : DIM });
  });
}

// ---------------------------------------------------------------- screens

function drawBackdrop(ctx, app) {
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#241a2e');
  grad.addColorStop(0.55, '#3a2430');
  grad.addColorStop(1, '#1c1418');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  // Ember motes drifting up.
  for (let i = 0; i < 70; i++) {
    const seed = tileHash(i, 3, 5);
    const x = (seed * W + app.time / 90 * (0.4 + seed)) % W;
    const y = H - ((app.time / 26 * (0.5 + seed) + seed * H) % (H + 40));
    ctx.fillStyle = `rgba(255,${140 + Math.floor(seed * 70)},60,${0.25 + seed * 0.5})`;
    ctx.beginPath();
    ctx.arc(x, y, 1 + seed * 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
  // Ash falling the other way, grey on the ember light.
  for (let i = 0; i < 46; i++) {
    const seed = tileHash(i, 11, 9);
    const x = (seed * W + Math.sin(app.time / 900 + i) * 26 + W) % W;
    const y = (app.time / 34 * (0.4 + seed * 0.7) + seed * H) % (H + 30);
    ctx.fillStyle = `rgba(210,200,205,${0.14 + seed * 0.3})`;
    ctx.beginPath();
    ctx.ellipse(x, y, 1.6 + seed * 2.4, 1 + seed * 1.4, seed * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  // Distant burned hills
  ctx.fillStyle = 'rgba(20,14,22,0.8)';
  ctx.beginPath();
  ctx.moveTo(0, 560);
  for (let x = 0; x <= W; x += 80) ctx.lineTo(x, 520 + Math.sin(x / 170) * 42);
  ctx.lineTo(W, H);
  ctx.lineTo(0, H);
  ctx.closePath();
  ctx.fill();
}

function drawMiniMap(ctx, map, x, y, w) {
  const tw = w / COLS;
  const th = tw;
  for (let ty = 0; ty < ROWS; ty++) {
    for (let tx = 0; tx < COLS; tx++) {
      ctx.fillStyle = TILE_COLORS[map.terrain[ty][tx]][(tx + ty) % 2];
      ctx.fillRect(x + tx * tw, y + ty * th, tw + 0.5, th + 0.5);
    }
  }
  for (const [px, py] of map.party) {
    ctx.fillStyle = PLAYER;
    ctx.beginPath();
    ctx.arc(x + (px + 0.5) * tw, y + (py + 0.5) * th, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const e of map.enemies) {
    ctx.fillStyle = ENEMY;
    ctx.beginPath();
    ctx.arc(x + (e.x + 0.5) * tw, y + (e.y + 0.5) * th, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(232,182,76,0.5)';
  ctx.strokeRect(x, y, w, ROWS * th);
  return ROWS * th;
}

function drawCampaign(ctx, app) {
  drawBackdrop(ctx, app);
  text(ctx, '⚑', W / 2, 40, { size: 40, color: GOLD, align: 'center' });
  text(ctx, 'ASHEN BANNER', W / 2, 86, { size: 58, bold: true, color: INK, align: 'center' });
  text(ctx, 'A turn-based tactics campaign in four battles', W / 2, 122,
    { size: 19, color: GOLD, align: 'center' });
  text(ctx, 'Five banner-sworn heroes. Speed decides the turn order. Terrain, forecasts and skills decide the rest.',
    W / 2, 146, { size: 15, color: DIM, align: 'center' });

  const cardW = 296;
  const cardH = 428;
  MAPS.forEach((map, i) => {
    const x = 28 + i * (cardW + 16);
    const y = 166;
    const hovered = app.mouse.x >= x && app.mouse.x <= x + cardW && app.mouse.y >= y && app.mouse.y <= y + cardH;
    panel(ctx, x, y, cardW, cardH, hovered ? 'rgba(46,34,40,0.96)' : 'rgba(26,20,30,0.94)');
    text(ctx, map.name, x + cardW / 2, y + 28, { size: 21, bold: true, align: 'center' });
    const stars = app.stars[map.id] || 0;
    text(ctx, '★'.repeat(stars) + '☆'.repeat(3 - stars), x + cardW / 2, y + 54,
      { size: 17, color: GOLD, align: 'center' });
    const mh = drawMiniMap(ctx, map, x + 28, y + 64, cardW - 56);
    text(ctx, `🎯 ${map.objective}`, x + cardW / 2, y + 79 + mh, { size: 15, bold: true, color: '#ffd9a0', align: 'center' });
    text(ctx, `5 heroes  vs  ${map.enemies.length} foes  ·  par ${map.par} rounds`,
      x + cardW / 2, y + 99 + mh, { size: 13, color: DIM, align: 'center', font: 'Verdana, sans-serif' });
    wrapText(ctx, map.brief, x + 22, y + 118 + mh, cardW - 44, 17, { size: 13, color: INK });
    button(ctx, app, x + 48, y + cardH - 56, cardW - 96, 42,
      stars ? '↻ Replay battle' : '⚔ Begin battle', `map:${i}`, { primary: true, size: 16 });
  });

  const y = 166 + cardH + 18;
  text(ctx, 'Difficulty:', 330, y + 20, { size: 16, bold: true, color: DIM });
  DIFFICULTIES.forEach((d, i) => {
    const selected = app.difficulty.id === d.id;
    button(ctx, app, 440 + i * 140, y, 128, 40, `${selected ? '● ' : ''}${d.name}`,
      `difficulty:${d.id}`, { primary: selected, size: 15 });
  });
  button(ctx, app, 880, y, 150, 40, '? How to play', 'help', { size: 15 });
  button(ctx, app, 1044, y, 150, 40, app.muted ? '🔇 Muted' : '🔊 Sound on', 'mute', { size: 15 });
}

function drawHelp(ctx, app) {
  ctx.fillStyle = 'rgba(10,8,14,0.78)';
  ctx.fillRect(0, 0, W, H);
  const x = 190;
  const y = 54;
  const w = W - 380;
  const h = H - 108;
  panel(ctx, x, y, w, h, 'rgba(28,22,32,0.98)');
  text(ctx, 'HOW TO PLAY — ASHEN BANNER', W / 2, y + 36, { size: 27, bold: true, color: GOLD, align: 'center' });
  const lines = [
    ['The turn order', 'Every unit acts once per round, fastest first — the queue across the top. On your unit’s turn: move (blue tiles), then attack or use a skill, in either order.'],
    ['Attacking', 'Click a red-ringed foe to see the forecast — damage, hit %, crit and the counterattack — then click again to strike. Archers hit at range 2–3, never adjacent.'],
    ['Skills ✦', 'Shieldwall guards allies · Sky Volley rains arrows · Ember Nova burns a cross · Mend heals 14 · Gallop moves +3 and charges. Cooldowns are on the unit card.'],
    ['Terrain', 'Cinderwood +2 DEF & cover · Hills +2 DEF, +10% hit from above · Ruins +3 DEF · Marsh is slow and exposed · Shrines & forts heal 6 · Water and walls block.'],
    ['Ember Draught 🧪', 'Every hero carries one draught: drink it as your action to restore 12 HP. Once per battle, per hero — save it for the Warden.'],
    ['Winning', 'Rout the enemy, seize the shrine (battle II), slay the Ashen Prior (battle III), break the Banner Gate (battle IV). Reinforcements ride in on later rounds — the brief warns you. Stars: win, lose nobody, beat par.'],
    ['Controls', 'Mouse: click tiles & foes, hover for previews.  Keys: WASD/arrows move cursor · Enter confirm · 1 attack · 2 skill · 3 draught · E end turn · U undo move · Esc pause/cancel · M mute · H help.'],
  ];
  let cy = y + 76;
  for (const [head, body] of lines) {
    text(ctx, head, x + 36, cy, { size: 17, bold: true, color: GOLD });
    cy = wrapText(ctx, body, x + 36, cy + 22, w - 72, 19, { size: 14.5 }) + 9;
  }
  button(ctx, app, W / 2 - 110, y + h - 62, 220, 44, 'Back to battle', 'closeOverlay', { primary: true, size: 16 });
}

function drawPause(ctx, app) {
  ctx.fillStyle = 'rgba(10,8,14,0.72)';
  ctx.fillRect(0, 0, W, H);
  const x = W / 2 - 210;
  const y = 170;
  panel(ctx, x, y, 420, 380, 'rgba(28,22,32,0.98)');
  text(ctx, '❚❚ PAUSED', W / 2, y + 48, { size: 32, bold: true, color: GOLD, align: 'center' });
  text(ctx, app.battle ? app.battle.map.name : '', W / 2, y + 84, { size: 16, color: DIM, align: 'center' });
  const items = [
    ['▶ Resume', 'resume', true],
    ['↻ Restart battle', 'restart', false],
    ['? How to play', 'help', false],
    [app.muted ? '🔇 Unmute' : '🔊 Mute', 'mute', false],
    ['☰ Campaign map', 'campaign', false],
  ];
  items.forEach(([label, action, primary], i) => {
    button(ctx, app, x + 60, y + 116 + i * 52, 300, 42, label, action, { primary, size: 16 });
  });
}

function drawResult(ctx, app) {
  const battle = app.battle;
  const won = battle.over === 'victory';
  ctx.fillStyle = 'rgba(10,8,14,0.62)';
  ctx.fillRect(0, 0, W, H);
  const x = W / 2 - 300;
  const y = 118;
  const w = 600;
  const h = 470;
  panel(ctx, x, y, w, h, 'rgba(28,22,32,0.97)');
  text(ctx, won ? '⚑ VICTORY' : '☠ DEFEAT', W / 2, y + 56,
    { size: 46, bold: true, color: won ? GOLD : '#ff8a80', align: 'center' });
  text(ctx, won
    ? (battle.seizeWin ? 'The Ember Shrine is yours. The banner still stands.'
      : battle.map.bossOnly ? 'The Ashen Prior is ash. The chapel bells ring again.'
      : 'The ford is clear. The banner still stands.')
    : 'The banner has fallen… this time. Re-form and try again.',
  W / 2, y + 96, { size: 16, color: INK, align: 'center' });
  if (won) {
    const stars = app.resultStars;
    for (let i = 0; i < 3; i++) {
      text(ctx, i < stars ? '★' : '☆', W / 2 + (i - 1) * 74, y + 146,
        { size: 54, color: i < stars ? GOLD : '#5a5266', align: 'center' });
    }
    text(ctx, `Win ${stars >= 1 ? '✓' : ''}   ·   No hero lost ${battle.stats.lost === 0 ? '✓' : '✗'}   ·   Beat par ${battle.map.par} rounds ${battle.round <= battle.map.par ? '✓' : '✗'}`,
      W / 2, y + 186, { size: 14, color: DIM, align: 'center', font: 'Verdana, sans-serif' });
  }
  const rows = [
    ['Rounds fought', `${battle.round}`],
    ['Damage dealt / taken', `${battle.stats.dealt} / ${battle.stats.taken}`],
    ['Foes felled', `${battle.stats.kills}`],
    ['Heroes lost', `${battle.stats.lost}`],
    ['Healing done', `${battle.stats.healed}`],
  ];
  rows.forEach(([label, value], i) => {
    const ry = y + 226 + i * 30;
    text(ctx, label, x + 90, ry, { size: 16, color: DIM });
    text(ctx, value, x + w - 90, ry, { size: 16, bold: true, align: 'right', font: 'Verdana, sans-serif' });
  });
  const by = y + h - 66;
  if (won && battle.mapIndex < MAPS.length - 1) {
    button(ctx, app, x + 36, by, 168, 46, 'Next battle ▸', 'nextMap', { primary: true, size: 16 });
  } else if (won) {
    button(ctx, app, x + 36, by, 168, 46, '⚑ Campaign won!', 'campaign', { primary: true, size: 15 });
  } else {
    button(ctx, app, x + 36, by, 168, 46, '↻ Try again', 'restart', { primary: true, size: 16 });
  }
  button(ctx, app, x + 216, by, 168, 46, '↻ Replay', 'restart', { size: 16 });
  button(ctx, app, x + w - 204, by, 168, 46, '☰ Campaign', 'campaign', { size: 16 });
}

// ------------------------------------------------------------------- main

export function drawScene(ctx, app) {
  app.buttons = [];
  if (app.screen === 'campaign') {
    drawCampaign(ctx, app);
  } else {
    const battle = app.battle;
    ctx.fillStyle = '#17121c';
    ctx.fillRect(0, 0, W, H);
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) drawTerrainTile(ctx, battle, x, y, app.time);
    }
    drawOverlays(ctx, app, app.time);
    // Board frame
    ctx.strokeStyle = 'rgba(232,182,76,0.65)';
    ctx.lineWidth = 3;
    ctx.strokeRect(BOARD_X - 2, BOARD_Y - 2, COLS * TILE + 4, ROWS * TILE + 4);
    const sorted = battle.units.filter((u) => u.alive).sort((a, b) => a.py - b.py);
    for (const unit of sorted) drawUnitOnBoard(ctx, app, unit, app.time);
    drawEffects(ctx, app);
    drawTopBar(ctx, app);
    drawSidebar(ctx, app);
    if (app.banner) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, app.banner.ttl / 350);
      panel(ctx, W / 2 - 260, 300, 520, 84, 'rgba(20,14,22,0.92)');
      text(ctx, app.banner.title, W / 2, 332, { size: 30, bold: true, color: GOLD, align: 'center' });
      if (app.banner.sub) text(ctx, app.banner.sub, W / 2, 362, { size: 15, color: INK, align: 'center' });
      ctx.restore();
    }
  }
  if (app.overlay === 'help') drawHelp(ctx, app);
  else if (app.overlay === 'pause') drawPause(ctx, app);
  else if (app.overlay === 'result') drawResult(ctx, app);
}

function drawEffects(ctx, app) {
  for (const p of app.particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const proj of app.projectiles) {
    ctx.strokeStyle = proj.color;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(proj.x - proj.vx * 0.03, proj.y - proj.vy * 0.03);
    ctx.lineTo(proj.x, proj.y);
    ctx.stroke();
    ctx.fillStyle = proj.color;
    ctx.beginPath();
    ctx.arc(proj.x, proj.y, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const f of app.floaters) {
    ctx.globalAlpha = Math.min(1, f.life / 300);
    text(ctx, f.text, f.x, f.y, {
      size: f.size, bold: true, align: 'center', color: f.color, font: 'Verdana, sans-serif',
    });
  }
  ctx.globalAlpha = 1;
}

export { key as tileKey };
