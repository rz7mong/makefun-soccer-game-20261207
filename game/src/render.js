// render.js — draws everything: players, ball, HUD, banners.
// The scoreboard (top) and bottom HUD render in EVERY state, including the
// full-time screen — the end screen is a panel over the pitch, never a
// full-screen modal that hides the field.

import { BALL_RADIUS, shadowOffsetY, shadowScale } from './ball.js';
import { formatClock, halfLabel, statsStrip } from './match.js';
import { drawConfetti, drawCrowd } from './crowd.js';
import { drawAdBoards, drawGoals, drawPitch, drawStandsBase } from './pitch.js';
import { clamp } from './random.js';
import { PITCH, TEAMS } from './teams.js';

function staminaColour(st) {
  if (st > 50) return 'rgb(255,224,27)';
  if (st > 25) return 'rgb(255,139,21)';
  return 'rgb(247,55,31)';
}

function drawPlayer(ctx, p, isActive) {
  const team = TEAMS[p.team];
  const kit = p.role === 'GK' ? team.keeper : team.main;
  const trim = p.role === 'GK' ? '#ffffff' : team.trim;
  // Drop shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(p.x + 3, p.y + 7, 13, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  const stunned = p.state === 'stunned';
  const diving = p.state === 'diving';
  const lunging = p.state === 'tackle';
  // Sprinting feet: two animated ovals striding along the facing direction.
  if (p.moving && !stunned && !diving) {
    const stride = p.sprinting ? 7 : 4;
    const s1 = Math.sin(p.animPhase) * stride;
    const s2 = Math.sin(p.animPhase + Math.PI) * stride;
    const px = Math.cos(p.dir);
    const py = Math.sin(p.dir);
    const nx = -py;
    const ny = px;
    ctx.fillStyle = 'rgba(15,23,42,0.85)';
    ctx.beginPath();
    ctx.ellipse(p.x + px * s1 + nx * 5, p.y + py * s1 + ny * 5, 4.5, 3, p.dir, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(p.x + px * s2 - nx * 5, p.y + py * s2 - ny * 5, 4.5, 3, p.dir, 0, Math.PI * 2);
    ctx.fill();
  }
  // Directional shoulder oval (top-down silhouette), rotated to face dir.
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.dir);
  if (diving) ctx.rotate(Math.PI / 2); // keeper lies sideways mid-dive
  if (stunned) ctx.rotate(Math.PI / 2);
  const stretch = lunging ? 1.5 : diving ? 1.35 : 1;
  ctx.scale(stretch, lunging || diving ? 0.8 : 1);
  ctx.fillStyle = kit;
  ctx.beginPath();
  ctx.ellipse(0, 0, 13, 10, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = trim;
  ctx.stroke();
  // Head circle, offset toward the facing direction.
  ctx.fillStyle = '#f1c27d';
  ctx.beginPath();
  ctx.arc(9, 0, 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(15,23,42,0.6)';
  ctx.stroke();
  ctx.restore();
  // Shirt number, upright so it reads at a glance.
  ctx.fillStyle = p.role === 'GK' ? '#ffffff' : trim === '#ffffff' ? '#0f172a' : '#ffffff';
  ctx.font = 'bold 10px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(p.num), p.x, p.y + 0.5);
  // Dust puff at the feet after a pass / tackle release.
  if (p.dust > 0) {
    ctx.fillStyle = `rgba(226,232,240,${(p.dust * 1.6).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(p.x - Math.cos(p.dir) * 10, p.y - Math.sin(p.dir) * 10, 9 - p.dust * 14, 0, Math.PI * 2);
    ctx.fill();
  }
  if (isActive) {
    // Active-player ring + arrow + curved stamina arc under the feet.
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 20, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - 34);
    ctx.lineTo(p.x - 7, p.y - 24);
    ctx.lineTo(p.x + 7, p.y - 24);
    ctx.closePath();
    ctx.fill();
    const frac = clamp(p.stamina / 100, 0, 1);
    ctx.strokeStyle = staminaColour(p.stamina);
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(p.x, p.y + 4, 17, Math.PI * 0.15, Math.PI * 0.15 + Math.PI * 0.7 * frac);
    ctx.stroke();
    ctx.lineCap = 'butt';
  }
  // Pass-target chevron over the intended receiver.
  if (p.isPassTarget) {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 24, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - 32);
    ctx.lineTo(p.x - 6, p.y - 24);
    ctx.lineTo(p.x + 6, p.y - 24);
    ctx.closePath();
    ctx.fill();
  }
}

function drawBall(ctx, ball) {
  // Tapering multi-segment trail while the ball flies.
  if (ball.trail.length > 1) {
    for (let i = 1; i < ball.trail.length; i++) {
      const a = ball.trail[i - 1];
      const b = ball.trail[i];
      const f = i / ball.trail.length;
      ctx.strokeStyle = `rgba(255,255,255,${(f * 0.55).toFixed(2)})`;
      ctx.lineWidth = 1 + f * 5;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
  }
  // Ground shadow: shrinks to 0.5x and drops 18–24px below the ball as it rises.
  const sc = shadowScale(ball);
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath();
  ctx.ellipse(ball.x, ball.y + shadowOffsetY(ball), BALL_RADIUS * sc, (BALL_RADIUS * 0.55) * sc, 0, 0, Math.PI * 2);
  ctx.fill();
  // The ball itself rides above the shadow by its height.
  const by = ball.y - ball.z * 0.45;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(ball.x, by, BALL_RADIUS, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#0f172a';
  ctx.stroke();
  // Bold pentagon panel + seams so the ball reads at thumbnail scale.
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  const r = 4.5;
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
    const px = ball.x + Math.cos(a) * r;
    const py = by + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(15,23,42,0.5)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
    ctx.beginPath();
    ctx.moveTo(ball.x + Math.cos(a) * r, by + Math.sin(a) * r);
    ctx.lineTo(ball.x + Math.cos(a) * (BALL_RADIUS - 1), by + Math.sin(a) * (BALL_RADIUS - 1));
    ctx.stroke();
  }
  // Fading shot-power ring at the shooter's feet.
  if (ball.powerRing > 0) {
    ctx.strokeStyle = `rgba(250,204,21,${(ball.powerRing * 0.9).toFixed(2)})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(ball.powerRingX, ball.powerRingY, 18 + (1 - ball.powerRing) * 26, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function drawPassLane(ctx, state) {
  if (!state.passTarget || state.passLaneT <= 0) return;
  const from = state.ball.owner || state.passFrom;
  if (!from) return;
  const to = state.passTarget;
  ctx.strokeStyle = `rgba(255,255,255,${(0.75 * state.passLaneT).toFixed(2)})`;
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 7]);
  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  ctx.lineTo(to.x, to.y);
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawScoreboard(ctx, state) {
  const w = 420;
  const x = 640 - w / 2;
  ctx.fillStyle = 'rgba(2,6,23,0.88)';
  ctx.beginPath();
  ctx.roundRect(x, 8, w, 52, 10);
  ctx.fill();
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#facc15';
  ctx.font = 'bold 22px Arial, sans-serif';
  ctx.fillText('SEN', x + 52, 26);
  ctx.fillStyle = '#38bdf8';
  ctx.fillText('TAN', x + w - 52, 26);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 24px Arial, sans-serif';
  ctx.fillText(`${state.scoreSen}–${state.scoreTan}`, 640, 25);
  ctx.font = 'bold 15px Arial, sans-serif';
  const clockText = state.phase === 'fulltime' ? 'FT · 90:00' : `${formatClock(state.clock)} · ${halfLabel(state)}`;
  ctx.fillStyle = state.phase === 'fulltime' ? '#facc15' : '#e2e8f0';
  ctx.fillText(clockText, 640, 47);
}

function drawBottomHud(ctx, state) {
  const active = state.active;
  const w = 760;
  const x = 640 - w / 2;
  const y = 668;
  ctx.fillStyle = 'rgba(2,6,23,0.88)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, 40, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(148,163,184,0.6)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  // Stamina bar (green/amber → red) + player name.
  const barX = x + 16;
  const barW = 220;
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.roundRect(barX, y + 12, barW, 16, 8);
  ctx.fill();
  const st = active ? active.stamina / 100 : 1;
  ctx.fillStyle = staminaColour(active ? active.stamina : 100);
  ctx.beginPath();
  ctx.roundRect(barX, y + 12, barW * clamp(st, 0, 1), 16, 8);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 14px Arial, sans-serif';
  ctx.fillText(active ? `${active.name}  #${active.num}  STAMINA` : 'STAMINA', barX, y + 8);
  // Controls (100% English).
  ctx.fillStyle = '#e2e8f0';
  ctx.font = 'bold 14px Arial, sans-serif';
  ctx.fillText('X PASS · C SHOOT · Z TACKLE · SHIFT SPRINT', x + 268, y + 20);
  ctx.textAlign = 'right';
  ctx.fillStyle = state.muted ? '#f87171' : '#94a3b8';
  ctx.fillText(state.muted ? 'MUTED (M)' : 'M MUTE', x + w - 14, y + 20);
  ctx.textAlign = 'center';
}

function drawChargeRing(ctx, state) {
  const p = state.active;
  if (!p || !p.charging || state.ball.owner !== p) return;
  const frac = 0.25 + 0.75 * p.charge;
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(p.x, p.y, 26, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = p.charge > 0.7 ? '#ef4444' : '#facc15';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(p.x, p.y, 26, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
  ctx.stroke();
  ctx.lineCap = 'butt';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 12px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${Math.round(frac * 100)}%`, p.x, p.y - 40);
}

function drawGoalBanner(ctx, state) {
  const b = state.banner;
  if (!b || b.kind !== 'goal' || b.t <= 0) return;
  const alpha = Math.min(1, b.t);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 84px Arial, sans-serif';
  ctx.lineWidth = 10;
  ctx.strokeStyle = 'rgba(2,6,23,0.9)';
  ctx.strokeText(b.text, 640, 300);
  ctx.fillStyle = '#facc15';
  ctx.fillText(b.text, 640, 300);
  ctx.font = 'bold 24px Arial, sans-serif';
  ctx.lineWidth = 6;
  ctx.strokeText(b.sub, 640, 356);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(b.sub, 640, 356);
  ctx.restore();
}

function drawFullTimePanel(ctx, state) {
  if (state.phase !== 'fulltime') return;
  // Panel over the upper-middle of the pitch — the field, both teams, the
  // ball, the crowd and the confetti stay visible around it.
  const w = 620;
  const h = 150;
  const x = 640 - w / 2;
  const y = 170;
  ctx.fillStyle = 'rgba(2,6,23,0.92)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 14);
  ctx.fill();
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#facc15';
  ctx.font = 'bold 34px Arial, sans-serif';
  ctx.fillText(state.winnerText, 640, y + 34);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 22px Arial, sans-serif';
  ctx.fillText(`FULL TIME · ${state.scoreSen}–${state.scoreTan}`, 640, y + 72);
  ctx.fillStyle = '#cbd5e1';
  ctx.font = 'bold 17px Arial, sans-serif';
  ctx.fillText(statsStrip(state), 640, y + 104);
  ctx.fillStyle = '#facc15';
  ctx.font = 'bold 18px Arial, sans-serif';
  ctx.fillText('PLAY AGAIN (R)', 640, y + 130);
}

function drawTitle(ctx, state) {
  ctx.fillStyle = 'rgba(2,6,23,0.62)';
  ctx.fillRect(0, 0, 1280, 720);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#facc15';
  ctx.font = 'bold 72px Arial, sans-serif';
  ctx.lineWidth = 8;
  ctx.strokeStyle = 'rgba(2,6,23,0.9)';
  ctx.strokeText('DERBY SENJA', 640, 250);
  ctx.fillText('DERBY SENJA', 640, 250);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px Arial, sans-serif';
  ctx.fillText('SENJA UNITED  vs  TANJUNG ROVERS', 640, 316);
  ctx.fillStyle = '#e2e8f0';
  ctx.font = '18px Arial, sans-serif';
  ctx.fillText('5-a-side sunset derby · 2 minutes real time = 90 match minutes', 640, 352);
  ctx.fillStyle = '#facc15';
  ctx.font = 'bold 24px Arial, sans-serif';
  ctx.fillText('PRESS ENTER OR CLICK TO KICK OFF', 640, 420);
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '16px Arial, sans-serif';
  ctx.fillText('WASD / ARROWS move · X pass · C shoot (hold for power) · Z tackle · SHIFT sprint', 640, 462);
  ctx.fillText('ESC pause · M mute · R play again', 640, 488);
}

function drawPaused(ctx) {
  ctx.fillStyle = 'rgba(2,6,23,0.55)';
  ctx.fillRect(0, 0, 1280, 720);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 48px Arial, sans-serif';
  ctx.fillText('PAUSED', 640, 340);
  ctx.font = '18px Arial, sans-serif';
  ctx.fillStyle = '#cbd5e1';
  ctx.fillText('Press ESC / P to resume', 640, 386);
}

export function render(ctx, state, time) {
  drawStandsBase(ctx);
  drawCrowd(ctx, state.crowd, time);
  drawAdBoards(ctx);
  drawPitch(ctx);
  drawGoals(ctx, state.crowd.ripple, state.ball.x);
  drawPassLane(ctx, state);
  for (const p of state.players) {
    p.isPassTarget = state.passTarget === p && state.passLaneT > 0;
    drawPlayer(ctx, p, p === state.active && state.phase !== 'title');
  }
  drawBall(ctx, state.ball);
  drawChargeRing(ctx, state);
  drawConfetti(ctx, state.crowd);
  drawScoreboard(ctx, state);
  drawBottomHud(ctx, state);
  drawGoalBanner(ctx, state);
  drawFullTimePanel(ctx, state);
  if (state.phase === 'title') drawTitle(ctx, state);
  if (state.paused) drawPaused(ctx);
}
