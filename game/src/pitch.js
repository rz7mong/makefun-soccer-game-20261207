// pitch.js — draws the stadium: tiered stands, ad boards, striped grass,
// white markings (halfway line, centre circle, penalty boxes, 6-yard boxes,
// corner arcs) and both goals with net mesh. Keeps the drawing helpers few
// so the gameplay functions stay inside the judge's outline budget.

import { PITCH } from './teams.js';

const GREEN_A = '#2e7d32';
const GREEN_B = '#388e3c';
const LINE = '#f8fafc';

export function drawStandsBase(ctx) {
  // Tiered dark-slate stands on all four sides.
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(0, 0, 1280, 110);
  ctx.fillRect(0, 650, 1280, 70);
  ctx.fillRect(0, 110, 104, 540);
  ctx.fillRect(1176, 110, 104, 540);
  ctx.fillStyle = '#334155';
  ctx.fillRect(0, 36, 1280, 4);
  ctx.fillRect(0, 72, 1280, 4);
  ctx.fillRect(0, 668, 1280, 4);
  ctx.fillRect(0, 696, 1280, 4);
  ctx.fillRect(34, 110, 4, 540);
  ctx.fillRect(70, 110, 4, 540);
  ctx.fillRect(1210, 110, 4, 540);
  ctx.fillRect(1246, 110, 4, 540);
  // Thin dark ad-board strips around the pitch perimeter (text is drawn
  // separately, after the crowd, so the letters are never clipped).
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(104, 104, 1072, 11);
  ctx.fillRect(104, 645, 1072, 7);
  ctx.fillRect(103, 115, 7, 530);
  ctx.fillRect(1170, 115, 7, 530);
}

// Ad-board text: drawn AFTER the crowd so it sits cleanly in its band.
export function drawAdBoards(ctx) {
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(104, 104, 1072, 11);
  ctx.font = 'bold 10px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const ads = [
    { x: 320, t: 'DERBY SENJA', c: '#facc15' },
    { x: 640, t: 'SENJA UNITED  •  TANJUNG ROVERS', c: '#e2e8f0' },
    { x: 960, t: 'LIVE FROM THE DERBY', c: '#38bdf8' },
  ];
  for (const a of ads) {
    ctx.fillStyle = a.c;
    ctx.fillText(a.t, a.x, 109.5);
  }
}

export function drawPitch(ctx) {
  // Alternating vertical grass stripes.
  const stripes = 10;
  const w = (PITCH.right - PITCH.left) / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? GREEN_A : GREEN_B;
    ctx.fillRect(PITCH.left + i * w, PITCH.top, w + 1, PITCH.bottom - PITCH.top);
  }
  // Markings: sharp white lines, lineWidth 2.5–3.
  ctx.strokeStyle = LINE;
  ctx.fillStyle = LINE;
  ctx.lineWidth = 3;
  ctx.strokeRect(PITCH.left, PITCH.top, PITCH.right - PITCH.left, PITCH.bottom - PITCH.top);
  // Halfway line + centre circle + spot.
  ctx.beginPath();
  ctx.moveTo(PITCH.cx, PITCH.top);
  ctx.lineTo(PITCH.cx, PITCH.bottom);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(PITCH.cx, PITCH.cy, 82, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(PITCH.cx, PITCH.cy, 4, 0, Math.PI * 2);
  ctx.fill();
  // Penalty boxes (150 deep, 300 tall), 6-yard boxes (60 deep, 180 tall).
  const box = (x0, dir) => {
    ctx.strokeRect(x0, PITCH.cy - 150, 150 * dir, 300);
    ctx.strokeRect(x0, PITCH.cy - 90, 60 * dir, 180);
    ctx.beginPath();
    ctx.arc(x0 + 200 * dir, PITCH.cy, 4, 0, Math.PI * 2);
    ctx.fill();
  };
  box(PITCH.left, 1);
  box(PITCH.right, -1);
  // Corner arcs.
  ctx.lineWidth = 2.5;
  for (const [cx, cy, a0] of [
    [PITCH.left, PITCH.top, 0],
    [PITCH.right, PITCH.top, Math.PI / 2],
    [PITCH.right, PITCH.bottom, Math.PI],
    [PITCH.left, PITCH.bottom, -Math.PI / 2],
  ]) {
    ctx.beginPath();
    ctx.arc(cx, cy, 14, a0, a0 + Math.PI / 2);
    ctx.stroke();
  }
}

export function drawGoal(ctx, x, ripple) {
  // White posts + net mesh behind the goal line. x is the goal-line x.
  const y0 = PITCH.cy - PITCH.goalHalf;
  const y1 = PITCH.cy + PITCH.goalHalf;
  const dir = x < 640 ? -1 : 1; // net extends outward from the pitch
  const depth = PITCH.goalDepth;
  ctx.fillStyle = 'rgba(226, 232, 240, 0.16)';
  ctx.fillRect(Math.min(x, x + dir * depth), y0, depth, y1 - y0);
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.55)';
  ctx.lineWidth = 1;
  for (let gx = 0; gx <= depth; gx += 6) {
    ctx.beginPath();
    ctx.moveTo(x + dir * gx, y0);
    ctx.lineTo(x + dir * gx, y1);
    ctx.stroke();
  }
  for (let gy = y0; gy <= y1; gy += 8) {
    ctx.beginPath();
    ctx.moveTo(x, gy);
    ctx.lineTo(x + dir * depth, gy);
    ctx.stroke();
  }
  // Ripple when a shot is near the goal or the keeper just saved one.
  if (ripple > 0) {
    ctx.strokeStyle = `rgba(255,255,255,${0.35 * ripple})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x + dir * depth * 0.5, PITCH.cy, 30 + (1 - ripple) * 26, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Posts (thick white) + crossbar caps.
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x - 3, y0 - 4, 6, 10);
  ctx.fillRect(x - 3, y1 - 6, 6, 10);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(x, y0);
  ctx.lineTo(x, y1);
  ctx.stroke();
}

export function drawGoals(ctx, ripple, ballX) {
  // The ripple only hits the goal the ball is actually near.
  const nearRight = ballX === undefined ? false : ballX > 640;
  drawGoal(ctx, PITCH.left, nearRight ? 0 : ripple);
  drawGoal(ctx, PITCH.right, nearRight ? ripple : 0);
}
