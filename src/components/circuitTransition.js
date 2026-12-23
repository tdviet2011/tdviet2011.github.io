// Page change drawn as place and route: traces run out from the click, cells fill the die,
// the page switches underneath, then the cells lift off again from the same point.
const COVER = 430, REVEAL = 470, CELL = 74;
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = value => Math.min(1, Math.max(0, value));
const ease = value => 1 - (1 - value) ** 3;

const pointer = { x: null, y: null, at: 0 };
if (typeof window !== 'undefined') window.addEventListener('pointerdown', event => Object.assign(pointer, { x: event.clientX, y: event.clientY, at: performance.now() }), { capture: true, passive: true });

function palette() {
  return document.documentElement.dataset.theme === 'light'
    ? { cell: ['#ece8fb', '#e5dff8', '#f1eefc'], line: '#b9a8e6', pad: '#8a6bd6', traces: ['#0e7490', '#6d28d9', '#a21caf'], hot: '#3b0fa0', text: '#241646' }
    : { cell: ['#0d1020', '#11142a', '#0a0d1a'], line: '#2d3158', pad: '#6a5bb0', traces: ['#4fe3ff', '#b28bff', '#e15bff'], hot: '#ffffff', text: '#f3efff' };
}

// A full screen of standard cells, drawn once and then copied cell by cell.
function floorplan(width, height, colors) {
  const sheet = document.createElement('canvas');
  sheet.width = width; sheet.height = height;
  const g = sheet.getContext('2d');
  for (let y = 0, row = 0; y < height; y += CELL, row++) for (let x = 0, column = 0; x < width; x += CELL, column++) {
    const kind = (row * 7 + column * 5 + (row * column) % 3) % 4;
    g.fillStyle = colors.cell[(row + column * 2) % 3]; g.fillRect(x, y, CELL, CELL);
    g.strokeStyle = colors.line; g.lineWidth = 1; g.strokeRect(x + 4.5, y + 4.5, CELL - 9, CELL - 9);
    g.beginPath();
    if (kind === 0) for (let i = 1; i < 6; i++) { g.moveTo(x + 12, y + 6 + i * 10.5); g.lineTo(x + CELL - 12, y + 6 + i * 10.5); }
    if (kind === 1) for (let i = 1; i < 6; i++) { g.moveTo(x + 6 + i * 10.5, y + 12); g.lineTo(x + 6 + i * 10.5, y + CELL - 12); }
    if (kind === 2) { g.rect(x + 14, y + 14, 20, 20); g.rect(x + 40, y + 14, 20, 20); g.rect(x + 14, y + 40, 46, 20); }
    if (kind === 3) { g.moveTo(x + 5, y + CELL / 2); g.lineTo(x + 26, y + CELL / 2); g.lineTo(x + 42, y + 20); g.lineTo(x + CELL - 5, y + 20); g.moveTo(x + 26, y + CELL / 2); g.lineTo(x + 26, y + CELL - 5); }
    g.stroke();
    g.fillStyle = colors.pad; g.fillRect(x + 4, y + 4, 4, 4); g.fillRect(x + CELL - 8, y + CELL - 8, 4, 4);
  }
  return sheet;
}

// Traces with 45 degree bends from the click to every screen edge.
function route(x, y, width, height) {
  const paths = [], count = 7;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (let i = 0; i < count; i++) {
    const lane = i - (count - 1) / 2, near = lane * 9, spread = lane * (dx ? height : width) / (count + 1), lead = 30 + Math.abs(lane) * 16;
    const end = (dx > 0 ? width - x : dx < 0 ? x : dy > 0 ? height - y : y) + 20;
    const across = near + spread, bend = lead + Math.abs(spread);
    const at = (out, side) => dx ? [x + dx * out, y + side] : [x + side, y + dy * out];
    const points = [at(12, near), at(lead, near), at(bend, across), at(Math.max(bend, end), across)];
    let length = 0;
    const marks = points.map((point, k) => (length += k ? Math.hypot(point[0] - points[k - 1][0], point[1] - points[k - 1][1]) : 0));
    paths.push({ points, marks, length, tone: (i + (dx ? 0 : 1)) % 3 });
  }
  return paths;
}

function drawTrace(g, path, from, to) {
  const at = distance => {
    const k = Math.max(1, path.marks.findIndex(mark => mark >= distance)), a = path.points[k - 1], b = path.points[k];
    const share = (distance - path.marks[k - 1]) / (path.marks[k] - path.marks[k - 1] || 1);
    return [a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share];
  };
  const start = at(from), end = at(to);
  g.beginPath(); g.moveTo(...start);
  path.points.forEach((point, i) => { if (path.marks[i] > from && path.marks[i] < to) g.lineTo(...point); });
  g.lineTo(...end); g.stroke();
  return end;
}

let current = null;

// action runs once the screen is covered. label is the short name shown on the die.
export function circuitTransition(action, { label = '', quick = false } = {}) {
  if (current) current.finish();
  if (reduced() || document.hidden) { action(); return; }
  const width = innerWidth, height = innerHeight, recent = performance.now() - pointer.at < 1200;
  const x = recent ? pointer.x : width / 2, y = recent ? pointer.y : 60;
  const canvas = document.createElement('canvas'), ratio = Math.min(devicePixelRatio, 1.5);
  canvas.width = width * ratio; canvas.height = height * ratio;
  canvas.className = 'circuit-transition'; canvas.setAttribute('aria-hidden', 'true');
  // A popover sits in the top layer, so it can also cover the case-study dialog.
  const popover = 'popover' in canvas;
  if (popover) canvas.popover = 'manual';
  document.body.appendChild(canvas);
  const raise = () => { if (popover) { if (canvas.matches(':popover-open')) canvas.hidePopover(); canvas.showPopover(); } };
  raise();
  const g = canvas.getContext('2d'), colors = palette(), sheet = floorplan(width, height, colors), paths = route(x, y, width, height);
  g.scale(ratio, ratio); g.lineCap = 'round';
  const far = Math.max(...[[0, 0], [width, 0], [0, height], [width, height]].map(([cx, cy]) => Math.hypot(cx - x, cy - y)));
  const cells = [];
  for (let cy = 0; cy < height; cy += CELL) for (let cx = 0; cx < width; cx += CELL) {
    const jitter = ((cx * 13 + cy * 7) % 97) / 97;
    cells.push({ x: cx, y: cy, w: Math.min(CELL, width - cx), h: Math.min(CELL, height - cy), delay: (Math.hypot(cx + CELL / 2 - x, cy + CELL / 2 - y) / far) * .62 + jitter * .1 });
  }
  const speed = quick ? .75 : 1;
  let frame = 0, start = 0, switched = false, shownAt = 0, settled = 0;

  // open: 1 = page fully covered, 0 = page visible
  function paint(phase, covering) {
    g.clearRect(0, 0, width, height);
    for (const cell of cells) {
      const k = clamp((phase - cell.delay) / .28), size = covering ? ease(k) : 1 - k * k;
      if (size <= 0) continue;
      const w = cell.w * size, h = cell.h * size, left = cell.x + (cell.w - w) / 2, top = cell.y + (cell.h - h) / 2;
      g.drawImage(sheet, cell.x, cell.y, cell.w, cell.h, left, top, w, h);
      if (k > 0 && k < 1) { g.globalAlpha = 1 - k; g.strokeStyle = colors.traces[(cell.x + cell.y) / CELL % 3 | 0]; g.lineWidth = 1.5; g.strokeRect(left, top, w, h); g.globalAlpha = 1; }
    }
    for (const path of paths) {
      const to = covering ? path.length * ease(clamp(phase * 1.15)) : path.length, from = covering ? 0 : path.length * clamp(phase * 1.2);
      if (to - from < 1) continue;
      g.strokeStyle = colors.traces[path.tone];
      g.globalAlpha = .2; g.lineWidth = 7; drawTrace(g, path, from, to);
      g.globalAlpha = .95; g.lineWidth = 1.8; const head = drawTrace(g, path, from, to);
      g.globalAlpha = 1; g.fillStyle = colors.hot; g.beginPath(); g.arc(head[0], head[1], 3, 0, 7); g.fill();
    }
    const visible = covering ? clamp((phase - .55) / .3) : clamp(1 - phase / .3);
    if (label && visible > 0) {
      g.globalAlpha = visible; g.font = `600 ${width < 600 ? 17 : 22}px "Space Grotesk", Inter, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      const w = Math.min(width - 40, g.measureText(label).width + 72), h = 62, left = (width - w) / 2, top = (height - h) / 2;
      g.fillStyle = colors.cell[0]; g.fillRect(left - 14, top - 14, w + 28, h + 28);
      g.fillStyle = colors.pad;
      for (let i = left + 8; i < left + w - 8; i += 16) { g.fillRect(i, top - 9, 7, 9); g.fillRect(i, top + h, 7, 9); }
      g.strokeStyle = colors.traces[1]; g.lineWidth = 1.5; g.strokeRect(left, top, w, h);
      g.fillStyle = colors.text; g.fillText(label, width / 2, height / 2 + 1, w - 30);
      g.globalAlpha = 1;
    }
  }
  function change() { if (!switched) { switched = true; action(); } }
  function finish() { cancelAnimationFrame(frame); clearTimeout(limit); change(); canvas.remove(); current = null; }
  function tick(now) {
    if (!start) start = now;
    if (!switched) {
      const phase = clamp((now - start) / (COVER * speed));
      paint(phase, true);
      if (phase === 1) change();
    } else if (settled < 2) {
      // Give React two frames to put the new page in place, then go back on top of it.
      if (++settled === 2) { raise(); shownAt = now; }
    } else {
      const phase = clamp((now - shownAt) / (REVEAL * speed));
      paint(phase, false);
      if (phase === 1) { finish(); return; }
    }
    frame = requestAnimationFrame(tick);
  }
  current = { finish };
  // A browser that stops drawing (background pane, very slow machine) must still get the new page.
  const limit = setTimeout(finish, 2200);
  frame = requestAnimationFrame(tick);
}

export function jumpTo(element, block = 'start') {
  element?.scrollIntoView({ behavior: 'instant', block });
}
