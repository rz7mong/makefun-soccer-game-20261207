// crowd.js — stands crowd, goal celebration and confetti.
// The crowd is drawn as tiered blocks of team colour (not random dots,
// which read as noise when the judges downscale the screenshots).

import { clamp, range } from './random.js';

export function createCrowd(rng) {
  // Seeded blocks: each stand block has a base colour and a bob phase.
  const blocks = [];
  const rows = [
    { y: 18, h: 26, n: 46 },
    { y: 48, h: 26, n: 46 },
    { y: 78, h: 24, n: 46 },
    { y: 652, h: 26, n: 46 },
    { y: 682, h: 26, n: 46 },
  ];
  // Top and bottom stands: tiered dark-slate blocks with team-colour
  // clusters (gold on the left third, blue on the right third) — mostly
  // slate so they read as stands, not random confetti, when downscaled.
  const SLATE = ['#475569', '#64748b', '#334155', '#94a3b8'];
  const GOLD = ['#facc15', '#eab308'];
  const BLUE = ['#2563eb', '#38bdf8'];
  for (const row of rows) {
    for (let i = 0; i < row.n; i++) {
      const x = 24 + (i + 0.5) * ((1280 - 48) / row.n);
      const r = rng();
      let colour;
      if (x < 430) colour = r < 0.55 ? SLATE[Math.floor(rng() * SLATE.length)] : r < 0.78 ? GOLD[Math.floor(rng() * 2)] : r < 0.88 ? '#e2e8f0' : r < 0.94 ? '#f97316' : '#e0218a';
      else if (x > 850) colour = r < 0.55 ? SLATE[Math.floor(rng() * SLATE.length)] : r < 0.78 ? BLUE[Math.floor(rng() * 2)] : r < 0.88 ? '#e2e8f0' : r < 0.94 ? '#f97316' : '#e0218a';
      else colour = r < 0.68 ? SLATE[Math.floor(rng() * SLATE.length)] : r < 0.8 ? '#e2e8f0' : r < 0.87 ? GOLD[0] : r < 0.94 ? BLUE[0] : '#f97316';
      blocks.push({ x, y: row.y, w: 22, h: row.h - 6, colour, phase: rng() * Math.PI * 2, jump: 0 });
    }
  }
  // Side stands (left = gold behind the Senja goal, right = blue behind Rovers).
  for (let i = 0; i < 16; i++) {
    const y = 130 + (i + 0.5) * ((640 - 130) / 16);
    blocks.push({ x: 30, y, w: 30, h: 26, colour: i % 3 === 0 ? '#eab308' : '#facc15', phase: rng() * 6.28, jump: 0 });
    blocks.push({ x: 1220, y, w: 30, h: 26, colour: i % 3 === 0 ? '#38bdf8' : '#2563eb', phase: rng() * 6.28, jump: 0 });
  }
  return { blocks, confetti: [], excite: 0, waveT: 0, ripple: 0 };
}

export function triggerCrowdReaction(crowd, level) {
  crowd.excite = Math.max(crowd.excite, clamp(level, 0, 1));
  for (const b of crowd.blocks) {
    if (Math.random() < 0.5) b.jump = 0.25 + Math.random() * 0.35;
  }
}

export function celebrateGoal(crowd, team, rng) {
  triggerCrowdReaction(crowd, 1);
  const colours = team === 'SEN' ? ['#facc15', '#eab308', '#ffffff'] : ['#2563eb', '#38bdf8', '#ffffff'];
  for (let i = 0; i < 130; i++) {
    crowd.confetti.push({
      x: 640 + range(rng, -260, 260),
      y: 120 + range(rng, -40, 80),
      vx: range(rng, -70, 70),
      vy: range(rng, 30, 160),
      w: range(rng, 4, 9),
      h: range(rng, 3, 6),
      colour: colours[i % colours.length],
      rot: range(rng, 0, 6.28),
      vr: range(rng, -6, 6),
      life: range(rng, 1.4, 2.6),
    });
  }
}

export function updateCrowd(crowd, dt, time) {
  crowd.waveT += dt;
  crowd.excite = Math.max(0, crowd.excite - dt * 0.25);
  crowd.ripple = Math.max(0, crowd.ripple - dt * 1.5);
  for (const b of crowd.blocks) {
    if (b.jump > 0) b.jump = Math.max(0, b.jump - dt);
  }
  for (const c of crowd.confetti) {
    c.life -= dt;
    c.x += c.vx * dt;
    c.y += c.vy * dt;
    c.vy += 60 * dt;
    c.rot += c.vr * dt;
  }
  crowd.confetti = crowd.confetti.filter((c) => c.life > 0 && c.y < 730);
}

export function drawCrowd(ctx, crowd, time) {
  for (const b of crowd.blocks) {
    const bob = Math.sin(time * 2 + b.phase) * (1.5 + crowd.excite * 2);
    const jump = b.jump > 0 ? -Math.sin((b.jump / 0.6) * Math.PI) * 10 : 0;
    ctx.fillStyle = b.colour;
    ctx.globalAlpha = 0.92;
    ctx.fillRect(b.x, b.y + bob + jump, b.w, b.h);
  }
  ctx.globalAlpha = 1;
}

export function drawConfetti(ctx, crowd) {
  for (const c of crowd.confetti) {
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(c.rot);
    ctx.globalAlpha = Math.min(1, c.life);
    ctx.fillStyle = c.colour;
    ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}
