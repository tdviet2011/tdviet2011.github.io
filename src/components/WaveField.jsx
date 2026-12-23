import { useEffect, useRef } from 'react';
import { usePortfolio, useReducedMotion } from '../hooks/usePortfolio';

// Faint mathematical waves behind the whole page: a 3D surface z = f(x, y, t) that changes
// from one function to the next while scrolling, and a band of 2D modulated sines.
const SURFACES = [
  (x, y, t) => { const r = Math.hypot(x, y) * 2.6 + .001; return 2.1 * Math.sin(r - t) / (1 + r * .42); },
  (x, y, t) => .62 * (Math.sin(Math.hypot(x - 1.9, y) * 3.4 - t) + Math.sin(Math.hypot(x + 1.9, y) * 3.4 - t)),
  (x, y, t) => 1.7 * Math.exp(-(x * x + y * y) * .16) * Math.cos(3 * x - t),
  (x, y, t) => .85 * Math.sin(x * 1.5 + t * .5) * Math.cos(y * 1.5 - t * .35),
];
const LINES = 30, STEPS = 52, SPAN = 4.6, FPS = 24;

export function WaveField() {
  const canvasRef = useRef(null);
  const { theme } = usePortfolio();
  const reduced = useReducedMotion();
  useEffect(() => {
    const canvas = canvasRef.current, g = canvas.getContext('2d');
    if (!g) return;
    const dark = theme === 'dark';
    let width = 0, height = 0, inks = [], frame = 0, last = 0, time = 2, progress = -1;

    function resize() {
      width = innerWidth; height = innerHeight;
      // Thin faint lines do not need more than one canvas pixel per CSS pixel.
      canvas.width = width; canvas.height = height;
      inks = [dark ? ['#4fe3ff', '#8f7bff', '#e15bff'] : ['#0e7490', '#6d28d9', '#a21caf'], dark ? ['#e15bff', '#8f7bff', '#4fe3ff'] : ['#a21caf', '#6d28d9', '#0e7490']].map(colors => {
        const ink = g.createLinearGradient(0, 0, width, 0);
        ink.addColorStop(0, `${colors[0]}00`); ink.addColorStop(.22, colors[0]); ink.addColorStop(.5, colors[1]); ink.addColorStop(.78, colors[2]); ink.addColorStop(1, `${colors[2]}00`);
        return ink;
      });
      draw();
    }

    function draw() {
      g.clearRect(0, 0, width, height);
      g.lineWidth = 1;
      // 3D surface, turning slowly
      const at = Math.max(0, progress) * (SURFACES.length - 1), from = Math.min(SURFACES.length - 2, Math.floor(at));
      const share = at - from, mix = share * share * (3 - 2 * share), f = SURFACES[from], next = SURFACES[from + 1];
      const yaw = .55 + time * .03, cos = Math.cos(yaw), sin = Math.sin(yaw);
      const size = Math.max(width, 760) * .135, cx = width * .5, cy = height * .7;
      const trace = (x, y, first) => {
        const z = mix < .001 ? f(x, y, time) : f(x, y, time) * (1 - mix) + next(x, y, time) * mix;
        const rx = x * cos - y * sin, ry = x * sin + y * cos, depth = 9 / (9 + ry);
        const px = cx + rx * size * depth, py = cy + (ry * -.36 - z * .5) * size * depth;
        if (first) g.moveTo(px, py); else g.lineTo(px, py);
      };
      g.strokeStyle = inks[0]; g.globalAlpha = dark ? .2 : .19;
      g.beginPath();
      for (let i = 0; i <= LINES; i++) {
        const a = -SPAN + 2 * SPAN * i / LINES;
        for (let k = 0; k <= STEPS; k++) trace(a, -SPAN + 2 * SPAN * k / STEPS, !k);
        for (let k = 0; k <= STEPS; k++) trace(-SPAN + 2 * SPAN * k / STEPS, a, !k);
      }
      g.stroke();
      // 2D: carrier under a moving Gaussian envelope, one curve per phase
      g.strokeStyle = inks[1];
      for (let i = 0; i < 7; i++) {
        g.globalAlpha = (dark ? .2 : .2) * (1 - i * .11);
        g.beginPath();
        for (let x = 0; x <= width; x += 7) {
          const u = x / width, envelope = .22 + Math.exp(-(((u - .5 - .26 * Math.sin(time * .16)) / .24) ** 2));
          const y = height * .2 + Math.sin(u * 21 - time * .9 + i * .24) * envelope * height * (.085 - i * .009);
          if (x) g.lineTo(x, y); else g.moveTo(x, y);
        }
        g.stroke();
      }
      g.globalAlpha = 1;
    }

    const where = () => Math.min(1, Math.max(0, scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight)));
    function tick(now) {
      frame = requestAnimationFrame(tick);
      const gap = now - last;
      if (gap < 1000 / FPS - 3) return;
      last = now;
      // A case study covers the page, so there is nothing to animate behind it.
      if (document.querySelector('dialog[open]')) return;
      time += Math.min(gap, 100) / 1000 * .75;
      progress += (where() - progress) * .12;
      draw();
    }
    const visibility = () => { cancelAnimationFrame(frame); if (!reduced && !document.hidden) { last = performance.now(); frame = requestAnimationFrame(tick); } };
    progress = where();
    resize(); visibility();
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', visibility);
    return () => { cancelAnimationFrame(frame); window.removeEventListener('resize', resize); document.removeEventListener('visibilitychange', visibility); };
  }, [theme, reduced]);
  return <canvas ref={canvasRef} className="wave-field" aria-hidden="true"/>;
}
