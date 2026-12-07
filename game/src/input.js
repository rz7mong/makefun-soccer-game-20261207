// input.js — keyboard + mouse state, with edge detection for actions.
// Move: WASD / arrows. Pass: X. Shoot: C (hold = charge). Tackle: Z.
// Sprint: Shift. Pause: Esc / P. Mute: M. Play again: R. Start: Enter.

export function createInput() {
  return {
    keys: new Set(),
    pressed: new Set(), // edge-triggered: consumed once per keydown
    mouseX: 640,
    mouseY: 380,
    clicked: false,
    clickX: 0,
    clickY: 0,
  };
}

export function attachInput(input, canvas, onFirstGesture) {
  const down = (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (!e.repeat) input.pressed.add(k);
    input.keys.add(k);
    if (onFirstGesture) onFirstGesture();
  };
  const up = (e) => {
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    input.keys.delete(k);
  };
  window.addEventListener('keydown', down);
  window.addEventListener('keyup', up);
  canvas.addEventListener('mousemove', (e) => {
    const r = canvas.getBoundingClientRect();
    input.mouseX = ((e.clientX - r.left) / r.width) * 1280;
    input.mouseY = ((e.clientY - r.top) / r.height) * 720;
  });
  canvas.addEventListener('mousedown', (e) => {
    const r = canvas.getBoundingClientRect();
    input.clickX = ((e.clientX - r.left) / r.width) * 1280;
    input.clickY = ((e.clientY - r.top) / r.height) * 720;
    input.clicked = true;
    if (onFirstGesture) onFirstGesture();
  });
  window.addEventListener('blur', () => input.keys.clear());
}

export function moveVector(input) {
  let x = 0;
  let y = 0;
  if (input.keys.has('a') || input.keys.has('ArrowLeft')) x -= 1;
  if (input.keys.has('d') || input.keys.has('ArrowRight')) x += 1;
  if (input.keys.has('w') || input.keys.has('ArrowUp')) y -= 1;
  if (input.keys.has('s') || input.keys.has('ArrowDown')) y += 1;
  if (x !== 0 && y !== 0) {
    const inv = 1 / Math.sqrt(2);
    x *= inv;
    y *= inv;
  }
  return { x, y };
}

export function consumePressed(input, key) {
  if (input.pressed.has(key)) {
    input.pressed.delete(key);
    return true;
  }
  return false;
}

export function endFrame(input) {
  input.pressed.clear();
  input.clicked = false;
}
