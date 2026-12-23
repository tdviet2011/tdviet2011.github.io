import { useEffect, useRef } from 'react';

// Canvas plus its HTML overlay. three.js is loaded on demand so it never delays the page text.
export function Chip3D({ macros, layer, focus, running, visible, reduced, dark, scroll, label, callouts, onHover, onPick, onFail }) {
  const canvas = useRef(null), overlay = useRef(null), chip = useRef(null);
  const latest = useRef(null);
  latest.current = { state: { layer, focus, running, visible, instant: reduced, dark }, onHover, onPick, onFail };

  useEffect(() => {
    let cancelled = false;
    const fail = () => { if (!cancelled) latest.current.onFail(); };
    const fonts = Promise.all(['600 100px "Space Grotesk"', '400 60px "JetBrains Mono"'].map(font => document.fonts.load(font))).catch(() => {});
    Promise.all([import('./scene'), fonts]).then(([{ createChipScene }]) => {
      if (cancelled) return;
      const lines = overlay.current.querySelectorAll('.lc-lead'), dots = overlay.current.querySelectorAll('.lc-lead-dot');
      const texts = overlay.current.querySelectorAll('.lc-note'), marks = overlay.current.querySelectorAll('.block');
      chip.current = createChipScene(canvas.current, {
        macros,
        onHover: id => latest.current.onHover(id),
        onPick: id => latest.current.onPick(id),
        onFail: fail,
        onFrame({ anchors, blocks }) {
          anchors.forEach(([x, y], i) => {
            const note = texts[i], tx = note.offsetLeft - 12, ty = note.offsetTop + 12;
            lines[i].setAttribute('d', `M${x.toFixed(1)} ${y.toFixed(1)}L${Math.max(tx - 26, Math.min(x + 8, tx - 6)).toFixed(1)} ${ty}H${tx}`);
            dots[i].setAttribute('cx', x.toFixed(1)); dots[i].setAttribute('cy', y.toFixed(1));
          });
          blocks.forEach(([x, y], i) => { marks[i].style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`; });
        },
      });
      chip.current.update({ ...latest.current.state, scroll: scroll.current });
      scroll.notify = value => chip.current?.update({ scroll: value });
      canvas.current.classList.add('is-ready'); overlay.current.classList.add('is-ready');
    }).catch(fail);
    return () => { cancelled = true; scroll.notify = null; chip.current?.dispose(); chip.current = null; };
  }, [macros, scroll]);
  useEffect(() => { chip.current?.update({ layer, focus, running, visible, instant: reduced, dark }); }, [layer, focus, running, visible, reduced, dark]);

  return <div className="chip-scene lc-3d" role="img" aria-label={label}>
    <canvas ref={canvas}/>
    <div ref={overlay} className="lc-overlay" aria-hidden="true">
      <svg>{callouts.map(([title]) => <g key={title}><path className="lc-lead"/><circle className="lc-lead-dot" r="3.5"/></g>)}</svg>
      {callouts.map(([title, ...rows]) => <div key={title} className="lc-note"><strong>{title}</strong>{rows.map(row => <span key={row}>{row}</span>)}</div>)}
      {/* Anchors for the data beam that runs from a block to its project card. */}
      {macros.map(macro => <i key={macro.id} data-block={macro.id}><b className="block"/></i>)}
    </div>
  </div>;
}
