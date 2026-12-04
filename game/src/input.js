import { CONFIG } from './config.js';

export function createInputController(canvas, onFirstInteraction) {
  const held = new Set();
  const justPressed = new Set();
  const clicks = [];
  const pointer = { x: CONFIG.canvasWidth * 0.5, y: CONFIG.canvasHeight * 0.5 };

  function normalizeKey(e) {
    if (e.code === 'Space') return 'Space';
    if (e.key.length === 1) return e.key.toLowerCase();
    return e.key;
  }

  function toCanvasCoords(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = CONFIG.canvasWidth / Math.max(1, rect.width);
    const scaleY = CONFIG.canvasHeight / Math.max(1, rect.height);
    return {
      x: (clientX - rect.left) * scaleX,
      y: (clientY - rect.top) * scaleY,
    };
  }

  window.addEventListener('keydown', (e) => {
    onFirstInteraction?.();
    const key = normalizeKey(e);
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(key)) {
      e.preventDefault();
    }
    if (!held.has(key)) {
      justPressed.add(key);
    }
    held.add(key);
  });

  window.addEventListener('keyup', (e) => {
    const key = normalizeKey(e);
    held.delete(key);
  });

  window.addEventListener('blur', () => {
    held.clear();
  });

  canvas.addEventListener('mousemove', (e) => {
    const pt = toCanvasCoords(e.clientX, e.clientY);
    pointer.x = pt.x;
    pointer.y = pt.y;
  });

  canvas.addEventListener('mousedown', (e) => {
    onFirstInteraction?.();
    canvas.focus();
    if (e.button !== 0) return;
    const pt = toCanvasCoords(e.clientX, e.clientY);
    pointer.x = pt.x;
    pointer.y = pt.y;
    clicks.push(pt);
  });

  function snapshotControls() {
    let thrustX = 0;
    let thrustY = 0;
    if (held.has('a') || held.has('ArrowLeft')) thrustX -= 1;
    if (held.has('d') || held.has('ArrowRight')) thrustX += 1;
    if (held.has('w') || held.has('ArrowUp')) thrustY -= 1;
    if (held.has('s') || held.has('ArrowDown')) thrustY += 1;

    return {
      thrustX,
      thrustY,
      boost: held.has('Shift'),
      holdE: held.has('e'),
      justPressedE: justPressed.has('e'),
      fire: held.has('Space'),
      toggleMap: justPressed.has('m'),
      escape: justPressed.has('Escape'),
      pause: justPressed.has('p'),
      restart: justPressed.has('r'),
      enter: justPressed.has('Enter') || justPressed.has('Space'),
      digits: ['1', '2', '3', '4', '5', '6', '7'].filter((d) => justPressed.has(d)),
      clicks: clicks.splice(0, clicks.length),
      pointer: { ...pointer },
    };
  }

  function clearFrameEdges() {
    justPressed.clear();
  }

  return {
    snapshotControls,
    clearFrameEdges,
  };
}
