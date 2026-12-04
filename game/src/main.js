import { CONFIG } from './config.js';
import { createInputController } from './input.js';
import { dist } from './random.js';
import {
  getDockRowRects,
  getMapLayout,
  mapSystemToScreen,
  renderWorld,
} from './render.js';
import { applyStagedShot, parseQueryParams } from './shots.js';
import { createSoundEngine } from './sound.js';
import {
  createWorld,
  plotCourseToPoint,
  plotCourseToSystem,
  stepWorld,
  triggerDockPurchase,
} from './world.js';

const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');
const statusLine = document.getElementById('status-line');

const { seed, shot } = parseQueryParams();
const sound = createSoundEngine();

function makeWorld(currentSeed) {
  return createWorld(currentSeed, {
    onSound: (name) => sound.play(name),
    onAnnounce: (msg) => {
      if (statusLine) statusLine.textContent = msg;
    },
  });
}

let world = makeWorld(seed);
const stagedTime = applyStagedShot(world, shot);
const isStagedShot = stagedTime !== null;

const input = createInputController(canvas, () => {
  sound.unlock();
});

function handleGlobalActions(controls) {
  if (world.mode === 'title') {
    if (controls.enter || controls.clicks.length > 0) {
      world.mode = 'playing';
      if (statusLine) statusLine.textContent = 'Expedition launched from Meridian Dock.';
    }
    return;
  }

  if (world.mode === 'won' || world.mode === 'lost') {
    if (controls.restart) {
      world = makeWorld(seed);
      world.mode = 'playing';
      if (statusLine) statusLine.textContent = 'New expedition launched from Meridian Dock.';
    }
    return;
  }

  if (controls.pause && (world.mode === 'playing' || world.mode === 'paused')) {
    world.mode = world.mode === 'playing' ? 'paused' : 'playing';
    return;
  }

  if (world.mode === 'paused') {
    if (controls.escape) world.mode = 'playing';
    return;
  }

  if (world.mode === 'dock') {
    for (const d of controls.digits) {
      triggerDockPurchase(world, Number.parseInt(d, 10));
    }
    for (const click of controls.clicks) {
      for (const rect of getDockRowRects()) {
        if (
          click.x >= rect.x &&
          click.x <= rect.x + rect.w &&
          click.y >= rect.y &&
          click.y <= rect.y + rect.h
        ) {
          triggerDockPurchase(world, rect.slot);
          break;
        }
      }
    }
    if (controls.justPressedE || controls.escape) {
      world.mode = 'playing';
      world.dockedStation = null;
      if (statusLine) statusLine.textContent = 'Undocked into open space.';
    }
    return;
  }

  if (controls.toggleMap) {
    world.mode = world.mode === 'map' ? 'playing' : 'map';
    return;
  }

  if (world.mode === 'map') {
    if (controls.escape) {
      world.mode = 'playing';
      return;
    }
    if (controls.clicks.length > 0) {
      const layout = getMapLayout();
      for (const click of controls.clicks) {
        let bestSys = null;
        let bestDist = 26;
        for (const sys of world.galaxy.systems) {
          const pos = mapSystemToScreen(sys, layout);
          const d = dist(click.x, click.y, pos.x, pos.y);
          if (d < bestDist) {
            bestDist = d;
            bestSys = sys;
          }
        }
        if (bestSys) {
          plotCourseToSystem(world, bestSys);
          sound.play('scan');
        }
      }
    }
    return;
  }

  // Playing mode mouse click sets autopilot course in world coordinates.
  if (world.mode === 'playing' && controls.clicks.length > 0) {
    const offsetX = world.cameraOffset?.x ?? 0;
    const offsetY = world.cameraOffset?.y ?? 0;
    const camX = Math.max(
      0,
      Math.min(CONFIG.worldWidth - CONFIG.canvasWidth, world.ship.x - CONFIG.canvasWidth * 0.5 + offsetX),
    );
    const camY = Math.max(
      0,
      Math.min(CONFIG.worldHeight - CONFIG.canvasHeight, world.ship.y - CONFIG.canvasHeight * 0.5 + offsetY),
    );
    const lastClick = controls.clicks[controls.clicks.length - 1];
    plotCourseToPoint(world, camX + lastClick.x, camY + lastClick.y, 'Nav Waypoint');
  }
}

if (isStagedShot) {
  renderWorld(ctx, world, stagedTime);
} else {
  let lastTimestamp = performance.now();
  let accumulator = 0;
  let animTime = 0;

  function frame(now) {
    const frameDt = Math.min(0.1, Math.max(0, (now - lastTimestamp) / 1000));
    lastTimestamp = now;
    accumulator += frameDt;
    animTime += frameDt;

    const controls = input.snapshotControls();
    handleGlobalActions(controls);

    while (accumulator >= CONFIG.fixedDt) {
      stepWorld(world, controls, CONFIG.fixedDt);
      accumulator -= CONFIG.fixedDt;
      // Edge-triggered actions only fire on first fixed step of a frame.
      controls.justPressedE = false;
      controls.clicks = [];
    }

    input.clearFrameEdges();
    renderWorld(ctx, world, animTime);
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}
