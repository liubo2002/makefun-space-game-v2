import { CONFIG } from './config.js';
import { clamp, dist, formatMissionTime } from './random.js';
import { getCargoCount, getShipStats } from './ship.js';
import { computeScore, getCurrentObjective } from './world.js';

const STARFIELD_LAYERS = createStarfieldLayers();

function createStarfieldLayers() {
  const layers = [];
  let s = 918273645;
  const next = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  const specs = [
    { count: 140, parallax: 0.14, minR: 0.7, maxR: 1.4, alpha: 0.45 },
    { count: 95, parallax: 0.28, minR: 1.0, maxR: 1.9, alpha: 0.7 },
    { count: 55, parallax: 0.46, minR: 1.3, maxR: 2.3, alpha: 0.9 },
  ];
  for (const spec of specs) {
    const stars = [];
    for (let i = 0; i < spec.count; i++) {
      stars.push({
        x: next() * 2200,
        y: next() * 1400,
        r: spec.minR + next() * (spec.maxR - spec.minR),
        phase: next() * Math.PI * 2,
        tint: next() < 0.2 ? '#9fd4ff' : next() < 0.15 ? '#ffd8a8' : '#eef5ff',
      });
    }
    layers.push({ ...spec, stars });
  }
  return layers;
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function drawPanel(ctx, x, y, w, h, borderColor = 'rgba(86, 226, 255, 0.36)', bgColor = 'rgba(7, 14, 30, 0.86)') {
  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, 8);
  ctx.fillStyle = bgColor;
  ctx.fill();
  ctx.lineWidth = 1.25;
  ctx.strokeStyle = borderColor;
  ctx.stroke();
  ctx.restore();
}

function drawBackground(ctx, camX, camY, stageTime) {
  const { canvasWidth, canvasHeight } = CONFIG;
  const bgGrad = ctx.createLinearGradient(0, 0, canvasWidth, canvasHeight);
  bgGrad.addColorStop(0, '#040814');
  bgGrad.addColorStop(0.55, '#071227');
  bgGrad.addColorStop(1, '#040917');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);

  // Soft cosmic nebula washes anchored softly in parallax space.
  const washes = [
    { wx: 480, wy: 240, r: 420, c1: 'rgba(34, 96, 178, 0.15)', p: 0.08 },
    { wx: 1020, wy: 560, r: 380, c1: 'rgba(130, 46, 156, 0.12)', p: 0.1 },
    { wx: 180, wy: 600, r: 320, c1: 'rgba(22, 138, 152, 0.11)', p: 0.09 },
  ];
  for (const w of washes) {
    const sx = ((w.wx - camX * w.p) % (canvasWidth + 400) + canvasWidth + 400) % (canvasWidth + 400) - 200;
    const sy = ((w.wy - camY * w.p) % (canvasHeight + 400) + canvasHeight + 400) % (canvasHeight + 400) - 200;
    const g = ctx.createRadialGradient(sx, sy, 10, sx, sy, w.r);
    g.addColorStop(0, w.c1);
    g.addColorStop(1, 'rgba(4, 8, 20, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(sx, sy, w.r, 0, Math.PI * 2);
    ctx.fill();
  }

  for (const layer of STARFIELD_LAYERS) {
    for (const star of layer.stars) {
      const sx = ((star.x - camX * layer.parallax) % canvasWidth + canvasWidth) % canvasWidth;
      const sy = ((star.y - camY * layer.parallax) % canvasHeight + canvasHeight) % canvasHeight;
      const twinkle = 0.72 + 0.28 * Math.sin(stageTime * 2.2 + star.phase);
      ctx.globalAlpha = layer.alpha * twinkle;
      ctx.fillStyle = star.tint;
      ctx.beginPath();
      ctx.arc(sx, sy, star.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

function drawHazards(ctx, world, camX, camY, stageTime) {
  for (const neb of world.galaxy.nebulae) {
    const sx = neb.x - camX;
    const sy = neb.y - camY;
    if (sx < -neb.radius - 40 || sx > CONFIG.canvasWidth + neb.radius + 40) continue;
    if (sy < -neb.radius - 40 || sy > CONFIG.canvasHeight + neb.radius + 40) continue;

    const grad = ctx.createRadialGradient(sx, sy, neb.radius * 0.12, sx, sy, neb.radius);
    grad.addColorStop(0, 'rgba(208, 72, 255, 0.26)');
    grad.addColorStop(0.62, 'rgba(148, 44, 212, 0.14)');
    grad.addColorStop(1, 'rgba(92, 22, 148, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(sx, sy, neb.radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.setLineDash([8, 8]);
    ctx.lineDashOffset = -stageTime * 16;
    ctx.strokeStyle = 'rgba(225, 112, 255, 0.34)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(sx, sy, neb.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  for (const field of world.galaxy.asteroidFields) {
    const sx = field.x - camX;
    const sy = field.y - camY;
    if (sx < -field.radius - 40 || sx > CONFIG.canvasWidth + field.radius + 40) continue;
    if (sy < -field.radius - 40 || sy > CONFIG.canvasHeight + field.radius + 40) continue;

    ctx.save();
    ctx.setLineDash([5, 7]);
    ctx.strokeStyle = 'rgba(255, 178, 84, 0.28)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(sx, sy, field.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    for (const rock of field.rocks) {
      const rx = sx + rock.dx;
      const ry = sy + rock.dy;
      ctx.save();
      ctx.translate(rx, ry);
      ctx.rotate(rock.rot + stageTime * 0.25);
      ctx.fillStyle = '#6f6760';
      ctx.strokeStyle = '#9b8f82';
      ctx.lineWidth = 1;
      ctx.beginPath();
      const s = rock.size;
      ctx.moveTo(-s * 0.8, -s * 0.3);
      ctx.lineTo(-s * 0.2, -s * 0.85);
      ctx.lineTo(s * 0.75, -s * 0.45);
      ctx.lineTo(s * 0.85, s * 0.4);
      ctx.lineTo(s * 0.1, s * 0.85);
      ctx.lineTo(-s * 0.7, s * 0.55);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }
}

function drawPlanet(ctx, planet, sx, sy, shipDist, stageTime, isScanning = false) {
  const { radius, colorScheme, type } = planet;

  // Orbiting rings behind planet half or atmospheric aura.
  const aura = ctx.createRadialGradient(sx, sy, radius * 0.65, sx, sy, radius * 1.48);
  aura.addColorStop(0, `${colorScheme.rimColor}33`);
  aura.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(sx, sy, radius * 1.48, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.arc(sx, sy, radius, 0, Math.PI * 2);
  ctx.clip();

  const bodyGrad = ctx.createRadialGradient(
    sx - radius * 0.35,
    sy - radius * 0.35,
    radius * 0.15,
    sx,
    sy,
    radius * 1.1,
  );
  bodyGrad.addColorStop(0, colorScheme.rimColor);
  bodyGrad.addColorStop(0.45, colorScheme.baseColor);
  bodyGrad.addColorStop(1, '#0c1222');
  ctx.fillStyle = bodyGrad;
  ctx.fillRect(sx - radius, sy - radius, radius * 2, radius * 2);

  if (type === 'gas giant') {
    for (let i = -3; i <= 3; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 224, 178, 0.24)' : 'rgba(128, 66, 30, 0.25)';
      ctx.fillRect(sx - radius, sy + i * (radius * 0.24), radius * 2, radius * 0.14);
    }
  } else if (type === 'rocky' || type === 'desert') {
    ctx.fillStyle = 'rgba(25, 28, 38, 0.28)';
    ctx.beginPath();
    ctx.arc(sx - radius * 0.28, sy + radius * 0.18, radius * 0.22, 0, Math.PI * 2);
    ctx.arc(sx + radius * 0.24, sy - radius * 0.22, radius * 0.15, 0, Math.PI * 2);
    ctx.arc(sx + radius * 0.12, sy + radius * 0.42, radius * 0.14, 0, Math.PI * 2);
    ctx.fill();
  } else if (type === 'lava') {
    ctx.strokeStyle = '#ff7b3b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(sx - radius * 0.65, sy - radius * 0.2);
    ctx.quadraticCurveTo(sx, sy + radius * 0.15, sx + radius * 0.55, sy - radius * 0.35);
    ctx.moveTo(sx - radius * 0.3, sy + radius * 0.55);
    ctx.quadraticCurveTo(sx + radius * 0.1, sy + radius * 0.1, sx + radius * 0.65, sy + radius * 0.45);
    ctx.stroke();
  } else if (type === 'ocean' || type === 'garden') {
    ctx.fillStyle = type === 'garden' ? 'rgba(98, 224, 152, 0.55)' : 'rgba(182, 236, 255, 0.35)';
    ctx.beginPath();
    ctx.ellipse(sx - radius * 0.22, sy - radius * 0.1, radius * 0.36, radius * 0.22, 0.4, 0, Math.PI * 2);
    ctx.ellipse(sx + radius * 0.26, sy + radius * 0.26, radius * 0.28, radius * 0.17, -0.3, 0, Math.PI * 2);
    ctx.fill();
  } else if (type === 'crystal') {
    ctx.strokeStyle = 'rgba(232, 206, 255, 0.65)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(sx - radius * 0.4, sy - radius * 0.6);
    ctx.lineTo(sx + radius * 0.1, sy);
    ctx.lineTo(sx - radius * 0.3, sy + radius * 0.5);
    ctx.moveTo(sx + radius * 0.1, sy);
    ctx.lineTo(sx + radius * 0.6, sy - radius * 0.2);
    ctx.stroke();
  }
  ctx.restore();

  if (planet.hasRings) {
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(-0.34);
    ctx.strokeStyle = type === 'ice' ? 'rgba(205, 245, 255, 0.68)' : 'rgba(240, 202, 156, 0.56)';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.ellipse(0, 0, radius * 1.72, radius * 0.42, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Relic beacon shimmer if relic unrecovered and scanned.
  if (planet.hasRelic && !planet.relicRecovered && planet.scanned) {
    const pulse = 0.5 + 0.5 * Math.sin(stageTime * 5);
    ctx.strokeStyle = `rgba(255, 214, 92, ${0.45 + 0.45 * pulse})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(sx, sy, radius + 9 + pulse * 4, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Show planet label when near.
  if (shipDist < 470) {
    ctx.save();
    ctx.font = '600 12px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    const tag = planet.scanned
      ? (planet.hasRelic && !planet.relicRecovered ? `${planet.name} ★ RELIC` : `${planet.name} ✓`)
      : planet.name;
    const textW = ctx.measureText(tag).width + 14;
    const labelY = sy + radius + (isScanning ? 26 : 10);
    drawRoundedRect(ctx, sx - textW * 0.5, labelY, textW, 20, 5);
    ctx.fillStyle = 'rgba(7, 14, 29, 0.82)';
    ctx.fill();
    ctx.strokeStyle = planet.hasRelic && planet.scanned && !planet.relicRecovered
      ? 'rgba(255, 214, 92, 0.7)'
      : 'rgba(116, 206, 255, 0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = planet.hasRelic && planet.scanned && !planet.relicRecovered ? '#ffe074' : '#dff1ff';
    ctx.fillText(tag, sx, labelY + 14);
    ctx.restore();
  }
}

function drawStation(ctx, station, sx, sy, stageTime) {
  ctx.save();
  ctx.translate(sx, sy);

  // Subtle docking ring.
  ctx.strokeStyle = station.isHome ? 'rgba(86, 226, 255, 0.25)' : 'rgba(255, 198, 92, 0.22)';
  ctx.setLineDash([4, 6]);
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(0, 0, CONFIG.exploration.dockRange, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.rotate(stageTime * 0.25);
  ctx.strokeStyle = station.isHome ? '#6de9ff' : '#ffd27a';
  ctx.fillStyle = '#172844';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, station.radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Four docking arms.
  for (let i = 0; i < 4; i++) {
    ctx.rotate(Math.PI * 0.5);
    ctx.fillStyle = '#25426b';
    ctx.fillRect(station.radius - 4, -4, 13, 8);
    ctx.fillStyle = station.isHome ? '#56e2ff' : '#ffbe55';
    ctx.fillRect(station.radius + 7, -2, 3, 4);
  }
  ctx.restore();

  ctx.save();
  ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = station.isHome ? '#70eeff' : '#ffd782';
  ctx.fillText(station.name.toUpperCase(), sx, sy - station.radius - 14);
  ctx.restore();
}

function drawSystemsAndPlanets(ctx, world, camX, camY, stageTime) {
  const { canvasWidth, canvasHeight } = CONFIG;

  for (const sys of world.galaxy.systems) {
    const sx = sys.x - camX;
    const sy = sys.y - camY;
    const inView =
      sx > -380 && sx < canvasWidth + 380 && sy > -380 && sy < canvasHeight + 380;
    if (!inView) continue;

    // Orbit tracks.
    ctx.save();
    ctx.strokeStyle = 'rgba(92, 138, 196, 0.14)';
    ctx.lineWidth = 1;
    for (const planet of sys.planets) {
      ctx.beginPath();
      ctx.arc(sx, sy, planet.orbitRadius, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();

    // Star glow & core.
    const glow = ctx.createRadialGradient(sx, sy, sys.starRadius * 0.2, sx, sy, sys.starRadius * 3.1);
    glow.addColorStop(0, sys.starColor.core);
    glow.addColorStop(0.35, sys.starColor.glow);
    glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(sx, sy, sys.starRadius * 3.1, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = sys.starColor.core;
    ctx.beginPath();
    ctx.arc(sx, sy, sys.starRadius, 0, Math.PI * 2);
    ctx.fill();

    // System header tag.
    ctx.save();
    ctx.font = '600 11px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = sys.charted ? 'rgba(130, 232, 255, 0.85)' : 'rgba(172, 194, 224, 0.65)';
    ctx.fillText(`${sys.name} · ${sys.starColor.spectral}`, sx, sy + sys.starRadius + 16);
    ctx.restore();

    if (sys.station) {
      drawStation(ctx, sys.station, sys.station.x - camX, sys.station.y - camY, stageTime);
    }

    for (const planet of sys.planets) {
      const px = planet.x - camX;
      const py = planet.y - camY;
      const d = dist(world.ship.x, world.ship.y, planet.x, planet.y);
      const isScanning = world.scanState?.planetId === planet.id;
      drawPlanet(ctx, planet, px, py, d, stageTime, isScanning);
    }
  }
}

function drawCourseAndScanOverlay(ctx, world, camX, camY, stageTime) {
  const ship = world.ship;
  const shipSx = ship.x - camX;
  const shipSy = ship.y - camY;

  if (world.course) {
    const tx = world.course.x - camX;
    const ty = world.course.y - camY;
    ctx.save();
    ctx.strokeStyle = 'rgba(86, 226, 255, 0.65)';
    ctx.lineWidth = 1.8;
    ctx.setLineDash([9, 7]);
    ctx.lineDashOffset = -stageTime * 28;
    ctx.beginPath();
    ctx.moveTo(shipSx, shipSy);
    ctx.lineTo(tx, ty);
    ctx.stroke();
    ctx.setLineDash([]);

    // Target reticle.
    ctx.strokeStyle = '#56e2ff';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(tx, ty, 16 + Math.sin(stageTime * 4) * 2, 0, Math.PI * 2);
    ctx.stroke();

    ctx.font = '600 11px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#8ef0ff';
    ctx.textAlign = 'center';
    ctx.fillText(`${world.course.name} (${world.course.fuelEstimate}f)`, tx, ty - 22);
    ctx.restore();
  }

  if (world.scanState) {
    const planet = world.galaxy.planets.find((p) => p.id === world.scanState.planetId);
    if (planet) {
      const px = planet.x - camX;
      const py = planet.y - camY;
      const pct = clamp(world.scanState.progress, 0, 1);
      const ringRadius = planet.radius + 18;
      const color = world.scanState.mode === 'relic'
        ? '#ffd966'
        : world.scanState.mode === 'harvest'
          ? '#6bffcf'
          : '#56e2ff';

      // Scan beam from ship to planet.
      ctx.save();
      ctx.strokeStyle = `${color}66`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(shipSx, shipSy);
      ctx.lineTo(px, py);
      ctx.stroke();

      // Track ring.
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(px, py, ringRadius, 0, Math.PI * 2);
      ctx.stroke();

      // Progress arc.
      ctx.strokeStyle = color;
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(px, py, ringRadius, -Math.PI * 0.5, -Math.PI * 0.5 + pct * Math.PI * 2);
      ctx.stroke();

      // Readout tag above planet.
      const verb = world.scanState.mode === 'relic'
        ? 'RECOVERING RELIC'
        : world.scanState.mode === 'harvest'
          ? 'HARVESTING'
          : 'SCANNING';
      const label = `${verb} ${Math.round(pct * 100)}%`;
      ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
      const w = ctx.measureText(label).width + 24;
      drawPanel(ctx, px - w * 0.5, py - ringRadius - 34, w, 24, color, 'rgba(6, 13, 28, 0.92)');
      ctx.fillStyle = color;
      ctx.textAlign = 'center';
      ctx.fillText(label, px, py - ringRadius - 18);
      ctx.restore();
    }
  }
}

function drawEntities(ctx, world, camX, camY, stageTime) {
  // Particles.
  for (const p of world.particles) {
    const sx = p.x - camX;
    const sy = p.y - camY;
    ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(sx, sy, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Player & pirate bolts.
  for (const bolt of world.bolts) {
    const sx = bolt.x - camX;
    const sy = bolt.y - camY;
    ctx.save();
    ctx.strokeStyle = '#7bf5ff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx - bolt.vx * 0.022, sy - bolt.vy * 0.022);
    ctx.stroke();
    ctx.restore();
  }

  for (const eb of world.enemyBolts) {
    const sx = eb.x - camX;
    const sy = eb.y - camY;
    ctx.save();
    ctx.fillStyle = '#ff5c5c';
    ctx.beginPath();
    ctx.arc(sx, sy, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Pirates.
  for (const pirate of world.pirates) {
    const sx = pirate.x - camX;
    const sy = pirate.y - camY;
    if (sx < -60 || sx > CONFIG.canvasWidth + 60 || sy < -60 || sy > CONFIG.canvasHeight + 60) continue;

    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(pirate.angle);
    ctx.fillStyle = pirate.flashTimer > 0 ? '#ffffff' : '#c93b47';
    ctx.strokeStyle = '#ff9898';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(15, 0);
    ctx.lineTo(-10, -10);
    ctx.lineTo(-5, 0);
    ctx.lineTo(-10, 10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    if (pirate.state === 'chase') {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 86, 86, 0.85)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(sx, sy, 20 + Math.sin(stageTime * 8) * 2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.font = '700 10px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#ff7b7b';
      ctx.textAlign = 'center';
      ctx.fillText('RAIDER', sx, sy - 24);
      ctx.restore();
    }
  }

  // Player survey ship.
  const ship = world.ship;
  const sx = ship.x - camX;
  const sy = ship.y - camY;

  if (ship.scoopingFuel) {
    ctx.save();
    ctx.strokeStyle = 'rgba(92, 240, 255, 0.72)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(sx, sy, 26 + Math.sin(stageTime * 9) * 3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(ship.angle);

  // Engine flame grows under thrust and boost.
  if (ship.thrustLevel > 0) {
    const flicker = 0.85 + 0.28 * Math.sin(stageTime * 38);
    const flameLen = (15 + ship.thrustLevel * 18) * flicker;
    const flameGrad = ctx.createLinearGradient(-12, 0, -12 - flameLen, 0);
    flameGrad.addColorStop(0, ship.boosting ? '#ffffff' : '#9cf8ff');
    flameGrad.addColorStop(0.45, ship.boosting ? '#5ce1ff' : '#ffad4d');
    flameGrad.addColorStop(1, 'rgba(255, 110, 40, 0)');
    ctx.fillStyle = flameGrad;
    ctx.beginPath();
    ctx.moveTo(-11, -5);
    ctx.lineTo(-12 - flameLen, 0);
    ctx.lineTo(-11, 5);
    ctx.closePath();
    ctx.fill();
  }

  // Twin outrigger survey wings.
  ctx.fillStyle = '#254268';
  ctx.strokeStyle = '#6fe8ff';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(18, 0);
  ctx.lineTo(2, -7);
  ctx.lineTo(-8, -14);
  ctx.lineTo(-13, -11);
  ctx.lineTo(-10, -4);
  ctx.lineTo(-13, 0);
  ctx.lineTo(-10, 4);
  ctx.lineTo(-13, 11);
  ctx.lineTo(-8, 14);
  ctx.lineTo(2, 7);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Center fuselage & glowing cockpit canopy.
  ctx.fillStyle = '#d7eaff';
  ctx.beginPath();
  ctx.moveTo(16, 0);
  ctx.lineTo(-7, -5);
  ctx.lineTo(-10, 0);
  ctx.lineTo(-7, 5);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#56e2ff';
  ctx.beginPath();
  ctx.ellipse(4, 0, 5.2, 2.6, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawOffscreenCourseArrow(ctx, world, camX, camY) {
  if (!world.course) return;
  const tx = world.course.x - camX;
  const ty = world.course.y - camY;
  const pad = 44;
  if (
    tx >= pad &&
    tx <= CONFIG.canvasWidth - pad &&
    ty >= pad &&
    ty <= CONFIG.canvasHeight - pad
  ) {
    return;
  }

  const cx = CONFIG.canvasWidth * 0.5;
  const cy = CONFIG.canvasHeight * 0.5;
  const angle = Math.atan2(ty - cy, tx - cx);
  const edgeX = clamp(tx, pad, CONFIG.canvasWidth - pad);
  const edgeY = clamp(ty, pad + 60, CONFIG.canvasHeight - pad - 40);

  ctx.save();
  ctx.translate(edgeX, edgeY);
  ctx.rotate(angle);
  ctx.fillStyle = '#56e2ff';
  ctx.strokeStyle = '#071426';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(12, 0);
  ctx.lineTo(-8, -8);
  ctx.lineTo(-4, 0);
  ctx.lineTo(-8, 8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  const d = Math.round(dist(world.ship.x, world.ship.y, world.course.x, world.course.y));
  ctx.save();
  ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#9ef3ff';
  ctx.textAlign = 'center';
  ctx.fillText(`${world.course.name} · ${d}u`, clamp(edgeX, 75, CONFIG.canvasWidth - 75), edgeY + 22);
  ctx.restore();
}

function drawHudBar(ctx, x, y, w, h, ratio, fillColor, warnActive) {
  drawRoundedRect(ctx, x, y, w, h, 4);
  ctx.fillStyle = 'rgba(13, 25, 48, 0.95)';
  ctx.fill();
  ctx.strokeStyle = warnActive ? 'rgba(255, 92, 92, 0.9)' : 'rgba(98, 178, 224, 0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();

  const innerW = Math.max(0, (w - 4) * clamp(ratio, 0, 1));
  if (innerW > 0) {
    drawRoundedRect(ctx, x + 2, y + 2, innerW, h - 4, 3);
    ctx.fillStyle = fillColor;
    ctx.fill();
  }
}

function drawPlanetInfoCard(ctx, world) {
  let planet = null;
  if (world.scanState) {
    planet = world.galaxy.planets.find((p) => p.id === world.scanState.planetId);
  } else {
    const stats = getShipStats(world.ship);
    let best = Infinity;
    for (const p of world.galaxy.planets) {
      const d = dist(world.ship.x, world.ship.y, p.x, p.y);
      if (d <= p.radius + stats.scanRange && d < best) {
        best = d;
        planet = p;
      }
    }
  }
  if (!planet) return;

  const x = CONFIG.canvasWidth - 332;
  const y = 148;
  const w = 316;
  const h = planet.scanned ? 168 : 112;
  drawPanel(ctx, x, y, w, h, 'rgba(98, 226, 255, 0.45)', 'rgba(7, 15, 32, 0.9)');

  ctx.save();
  ctx.font = '700 14px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#e7f4ff';
  ctx.fillText(planet.name, x + 14, y + 24);

  ctx.font = '600 11px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#7adfff';
  ctx.fillText(`${planet.label} World · ${planet.systemName}`, x + 14, y + 42);

  if (!planet.scanned) {
    const pct = world.scanState?.planetId === planet.id ? Math.round(world.scanState.progress * 100) : 0;
    ctx.fillStyle = '#ffcf70';
    ctx.fillText(
      pct > 0 ? `Telemetry Sweep: ${pct}% complete` : 'Unscanned — Hold E to survey',
      x + 14,
      y + 68,
    );
    ctx.fillStyle = '#9bb8d8';
    ctx.fillText(`Projected Yield: ${planet.cargoName} (~${planet.cargoValue} cr/u)`, x + 14, y + 88);
  } else {
    let rowY = y + 66;
    for (const f of planet.findings.slice(0, 3)) {
      ctx.fillStyle = f.kind === 'relic' ? '#ffe074' : f.resolved ? '#7ce8ba' : '#cbe6ff';
      const status = f.resolved ? '✓' : '•';
      ctx.fillText(`${status} ${f.title}`, x + 14, rowY);
      ctx.fillStyle = '#8fb0d4';
      ctx.fillText(f.detail.slice(0, 44), x + 24, rowY + 14);
      rowY += 32;
    }
  }
  ctx.restore();
}

function drawHud(ctx, world, stageTime) {
  const ship = world.ship;
  const stats = getShipStats(ship);
  const cargoCount = getCargoCount(ship);

  // Top-left Ship Telemetry Panel.
  const hullWarn = world.warnings.lowHull || world.hullFlashTimer > 0 || world.warnings.radiation || world.warnings.asteroid || world.warnings.pirate;
  drawPanel(
    ctx,
    16,
    14,
    332,
    120,
    hullWarn ? 'rgba(255, 92, 92, 0.88)' : 'rgba(86, 226, 255, 0.38)',
    hullWarn && Math.sin(stageTime * 14) > 0 ? 'rgba(44, 12, 20, 0.88)' : 'rgba(7, 14, 30, 0.86)',
  );

  ctx.save();
  ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = hullWarn ? '#ff8b8b' : '#b7dcff';
  ctx.fillText('HULL', 30, 38);
  ctx.textAlign = 'right';
  ctx.fillStyle = hullWarn ? '#ff7c7c' : '#eff8ff';
  ctx.fillText(`${Math.ceil(ship.hull)} / ${ship.maxHull}`, 332, 38);
  ctx.textAlign = 'left';
  drawHudBar(
    ctx,
    84,
    27,
    176,
    14,
    ship.hull / ship.maxHull,
    hullWarn ? '#ff5555' : '#4ce0a2',
    hullWarn,
  );

  const fuelWarn = world.warnings.lowFuel;
  ctx.fillStyle = fuelWarn ? '#ffd166' : '#b7dcff';
  ctx.fillText('FUEL', 30, 64);
  ctx.textAlign = 'right';
  ctx.fillStyle = ship.scoopingFuel ? '#6cf7ff' : fuelWarn ? '#ffd166' : '#eff8ff';
  ctx.fillText(
    `${Math.ceil(ship.fuel)} / ${stats.maxFuel}${ship.scoopingFuel ? ' +SCOOP' : ''}`,
    332,
    64,
  );
  ctx.textAlign = 'left';
  drawHudBar(
    ctx,
    84,
    53,
    176,
    14,
    ship.fuel / stats.maxFuel,
    ship.scoopingFuel ? '#6cf7ff' : fuelWarn ? '#ffb742' : '#4bb9ff',
    fuelWarn,
  );

  // Resource pills: Credits, Cargo, Data.
  ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#ffd670';
  ctx.fillText(`CR ${ship.credits}`, 30, 98);
  ctx.fillStyle = cargoCount >= stats.cargoCapacity ? '#ffae5e' : '#8ef0ff';
  ctx.fillText(`CARGO ${cargoCount}/${stats.cargoCapacity}`, 114, 98);
  ctx.fillStyle = '#b4a8ff';
  ctx.fillText(`DATA ${ship.dataCount}`, 246, 98);

  if (hullWarn) {
    ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#ff9c9c';
    const cause = world.warnings.radiation
      ? 'RADIATION EXPOSURE'
      : world.warnings.asteroid
        ? 'ASTEROID IMPACT — SLOW DOWN'
        : world.warnings.pirate
          ? 'PIRATE ATTACK (SPACE TO FIRE)'
          : 'CRITICAL HULL INTEGRITY';
    ctx.fillText(`⚠ ${cause}`, 30, 120);
  } else if (ship.fuel <= 0) {
    const secsLeft = Math.max(0, Math.ceil(CONFIG.ship.rescueWaitSeconds - ship.zeroFuelTime));
    ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#ffd166';
    ctx.fillText(`NO FUEL — RESCUE TOW IN ${secsLeft}s`, 30, 120);
  } else {
    ctx.font = '500 11px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#7fa1c9';
    ctx.fillText('M Map · E Scan/Dock · Space Blaster · Shift Boost', 30, 120);
  }
  ctx.restore();

  // Top-right Mission Progress Panel.
  drawPanel(ctx, CONFIG.canvasWidth - 362, 14, 346, 120);
  ctx.save();
  ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#70eeff';
  ctx.fillText(`SYSTEMS CHARTED: ${world.chartedCount} / ${CONFIG.mission.requiredSystems}`, CONFIG.canvasWidth - 346, 38);

  ctx.fillStyle = '#ffe074';
  ctx.fillText(`RELICS: ${ship.relics} / ${CONFIG.mission.requiredRelics}`, CONFIG.canvasWidth - 346, 62);
  for (let i = 0; i < CONFIG.mission.requiredRelics; i++) {
    const dx = CONFIG.canvasWidth - 230 + i * 22;
    const dy = 57;
    ctx.beginPath();
    ctx.moveTo(dx, dy - 6);
    ctx.lineTo(dx + 6, dy);
    ctx.lineTo(dx, dy + 6);
    ctx.lineTo(dx - 6, dy);
    ctx.closePath();
    ctx.fillStyle = i < ship.relics ? '#ffe074' : 'rgba(255, 224, 116, 0.18)';
    ctx.fill();
    ctx.strokeStyle = '#ffe074';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  ctx.textAlign = 'right';
  ctx.fillStyle = '#9ec0e6';
  ctx.fillText(`TIME ${formatMissionTime(world.elapsed)}`, CONFIG.canvasWidth - 30, 38);
  ctx.fillStyle = '#6f8eb3';
  ctx.fillText(`SEED ${world.seed}`, CONFIG.canvasWidth - 30, 62);
  ctx.textAlign = 'left';

  ctx.font = '600 12px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#e5f2ff';
  ctx.fillText('OBJECTIVE:', CONFIG.canvasWidth - 346, 88);
  ctx.font = '500 12px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#a7d6ff';
  ctx.fillText(getCurrentObjective(world).slice(0, 50), CONFIG.canvasWidth - 346, 108);
  ctx.restore();

  // Bottom-left Discovery Log (latest 5 entries).
  const entries = world.log.slice(0, CONFIG.exploration.maxLogEntries);
  const logH = 34 + entries.length * 22;
  const logY = CONFIG.canvasHeight - logH - 14;
  drawPanel(ctx, 16, logY, 470, logH, 'rgba(86, 226, 255, 0.34)', 'rgba(6, 13, 27, 0.84)');
  ctx.save();
  ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#70eeff';
  ctx.fillText('DISCOVERY LOG', 30, logY + 20);
  ctx.font = '500 11px "Segoe UI", system-ui, sans-serif';
  entries.forEach((entry, idx) => {
    const ry = logY + 40 + idx * 22;
    ctx.fillStyle = '#6a89ae';
    ctx.fillText(`[${entry.time}]`, 30, ry);
    ctx.fillStyle =
      entry.kind === 'warning'
        ? '#ff8787'
        : entry.kind === 'relic'
          ? '#ffe074'
          : entry.kind === 'harvest'
            ? '#72ffd8'
            : entry.kind === 'dock'
              ? '#ffbe55'
              : '#dceeff';
    ctx.fillText(entry.text.slice(0, 62), 78, ry);
  });
  ctx.restore();

  // Top-center Discovery Banner.
  if (world.banner) {
    const bw = 460;
    const bh = 62;
    const bx = (CONFIG.canvasWidth - bw) * 0.5;
    const by = 16;
    const accent = world.banner.kind === 'relic'
      ? '#ffe074'
      : world.banner.kind === 'warning'
        ? '#ff7575'
        : world.banner.kind === 'harvest'
          ? '#6bffcf'
          : '#56e2ff';
    drawPanel(ctx, bx, by, bw, bh, accent, 'rgba(8, 17, 36, 0.94)');
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = '700 15px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = accent;
    ctx.fillText(world.banner.title, CONFIG.canvasWidth * 0.5, by + 26);
    ctx.font = '500 12px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#e5f2ff';
    ctx.fillText(world.banner.subtitle.slice(0, 62), CONFIG.canvasWidth * 0.5, by + 46);
    ctx.restore();
  }

  // Bottom-center Action Prompt.
  if (world.nearbyPrompt) {
    ctx.save();
    ctx.font = '700 13px "Segoe UI", system-ui, sans-serif';
    const tw = ctx.measureText(world.nearbyPrompt).width + 36;
    const px = (CONFIG.canvasWidth - tw) * 0.5;
    const py = CONFIG.canvasHeight - 54;
    drawPanel(ctx, px, py, tw, 34, 'rgba(104, 240, 255, 0.65)', 'rgba(8, 18, 38, 0.9)');
    ctx.fillStyle = '#e9f8ff';
    ctx.textAlign = 'center';
    ctx.fillText(world.nearbyPrompt, CONFIG.canvasWidth * 0.5, py + 22);
    ctx.restore();
  }

  drawPlanetInfoCard(ctx, world);
}

export function getMapLayout() {
  const x = 110;
  const y = 62;
  const w = CONFIG.canvasWidth - 220;
  const h = CONFIG.canvasHeight - 124;
  return { x, y, w, h, pad: 34 };
}

export function mapSystemToScreen(sys, layout) {
  const innerW = layout.w - layout.pad * 2;
  const innerH = layout.h - layout.pad * 2 - 42;
  return {
    x: layout.x + layout.pad + (sys.x / CONFIG.worldWidth) * innerW,
    y: layout.y + layout.pad + 38 + (sys.y / CONFIG.worldHeight) * innerH,
  };
}

function drawStarMapOverlay(ctx, world, stageTime) {
  ctx.save();
  ctx.fillStyle = 'rgba(3, 7, 17, 0.72)';
  ctx.fillRect(0, 0, CONFIG.canvasWidth, CONFIG.canvasHeight);

  const layout = getMapLayout();
  drawPanel(ctx, layout.x, layout.y, layout.w, layout.h, 'rgba(86, 226, 255, 0.55)', 'rgba(6, 13, 28, 0.96)');

  ctx.font = '700 18px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#70eeff';
  ctx.fillText('SECTOR STAR CHART', layout.x + 24, layout.y + 34);

  ctx.font = '500 12px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#9ec1e6';
  ctx.fillText('Click any system to plot course · Bright: charted · Gold ring: hinted relic · M / Esc to close', layout.x + 235, layout.y + 33);

  const scaleX = (layout.w - layout.pad * 2) / CONFIG.worldWidth;
  const scaleY = (layout.h - layout.pad * 2 - 42) / CONFIG.worldHeight;
  const originX = layout.x + layout.pad;
  const originY = layout.y + layout.pad + 38;

  // Hazard circles on map.
  for (const neb of world.galaxy.nebulae) {
    ctx.fillStyle = 'rgba(186, 72, 245, 0.16)';
    ctx.strokeStyle = 'rgba(210, 108, 255, 0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(originX + neb.x * scaleX, originY + neb.y * scaleY, neb.radius * scaleX, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  for (const field of world.galaxy.asteroidFields) {
    ctx.fillStyle = 'rgba(255, 178, 72, 0.14)';
    ctx.strokeStyle = 'rgba(255, 186, 92, 0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(originX + field.x * scaleX, originY + field.y * scaleY, field.radius * scaleX, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Plotted course line on map.
  const shipMapX = originX + world.ship.x * scaleX;
  const shipMapY = originY + world.ship.y * scaleY;
  if (world.course) {
    const cx = originX + world.course.x * scaleX;
    const cy = originY + world.course.y * scaleY;
    ctx.strokeStyle = '#56e2ff';
    ctx.lineWidth = 2;
    ctx.setLineDash([7, 5]);
    ctx.beginPath();
    ctx.moveTo(shipMapX, shipMapY);
    ctx.lineTo(cx, cy);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // All 28 star systems.
  for (const sys of world.galaxy.systems) {
    const pos = mapSystemToScreen(sys, layout);
    if (sys.relicHinted) {
      ctx.strokeStyle = '#ffe074';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, 13 + Math.sin(stageTime * 4) * 2, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.fillStyle = sys.isHome ? '#6ef3ff' : sys.charted ? '#dff4ff' : '#4a6185';
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, sys.isHome ? 6.5 : sys.charted ? 5.2 : 4, 0, Math.PI * 2);
    ctx.fill();

    if (sys.station) {
      ctx.strokeStyle = '#ffbe55';
      ctx.lineWidth = 1.3;
      ctx.strokeRect(pos.x + 6, pos.y - 8, 5, 5);
    }

    ctx.font = sys.charted || sys.isHome || sys.relicHinted
      ? '600 10px "Segoe UI", system-ui, sans-serif'
      : '400 10px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = sys.isHome ? '#70eeff' : sys.relicHinted ? '#ffe074' : sys.charted ? '#cfe8ff' : '#6f87aa';
    ctx.textAlign = 'center';
    ctx.fillText(sys.isHome ? 'MERIDIAN (HOME)' : sys.name, pos.x, pos.y + 15);
  }

  // Ship marker on map.
  ctx.save();
  ctx.translate(shipMapX, shipMapY);
  ctx.rotate(world.ship.angle);
  ctx.fillStyle = '#5cffcb';
  ctx.beginPath();
  ctx.moveTo(8, 0);
  ctx.lineTo(-5, -5);
  ctx.lineTo(-3, 0);
  ctx.lineTo(-5, 5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Compact legend at bottom-left of map.
  const legW = 470;
  const legH = 34;
  const legX = layout.x + 20;
  const legY = layout.y + layout.h - legH - 14;
  drawPanel(ctx, legX, legY, legW, legH, 'rgba(86, 226, 255, 0.32)', 'rgba(10, 21, 44, 0.92)');
  ctx.font = '600 11px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'left';
  const legendItems = [
    { color: '#6ef3ff', text: 'Home' },
    { color: '#dff4ff', text: 'Charted' },
    { color: '#4a6185', text: 'Uncharted' },
    { color: '#ffe074', text: 'Relic Hint' },
    { color: '#d26cff', text: 'Radiation' },
    { color: '#ffb85c', text: 'Debris' },
  ];
  let lx = legX + 14;
  for (const item of legendItems) {
    ctx.fillStyle = item.color;
    ctx.beginPath();
    ctx.arc(lx, legY + 17, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#cfe4ff';
    ctx.fillText(item.text, lx + 9, legY + 21);
    lx += ctx.measureText(item.text).width + 24;
  }

  // Course & Fuel Estimate readout box at bottom-right of map.
  const boxW = 310;
  const boxH = 54;
  const boxX = layout.x + layout.w - boxW - 20;
  const boxY = layout.y + layout.h - boxH - 14;
  drawPanel(ctx, boxX, boxY, boxW, boxH, 'rgba(86, 226, 255, 0.5)', 'rgba(10, 21, 44, 0.95)');
  ctx.textAlign = 'left';
  ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
  if (world.course) {
    ctx.fillStyle = '#70eeff';
    ctx.fillText(`COURSE: ${world.course.name}`, boxX + 14, boxY + 22);
    ctx.fillStyle = world.course.fuelEstimate > world.ship.fuel ? '#ff8b8b' : '#ffe074';
    ctx.fillText(
      `EST. FUEL: ${world.course.fuelEstimate} u  (TANK: ${Math.ceil(world.ship.fuel)} u)`,
      boxX + 14,
      boxY + 41,
    );
  } else {
    ctx.fillStyle = '#9bb8d8';
    ctx.fillText('NO ACTIVE COURSE — CLICK A SYSTEM', boxX + 14, boxY + 32);
  }
  ctx.restore();
}

export function getDockRowRects() {
  const x = 230;
  const y = 92;
  const w = CONFIG.canvasWidth - 460;
  const rows = [];
  for (let i = 0; i < 7; i++) {
    rows.push({
      slot: i + 1,
      x: x + 28,
      y: y + 148 + i * 52,
      w: w - 56,
      h: 44,
    });
  }
  return rows;
}

function drawDockOverlay(ctx, world) {
  ctx.save();
  ctx.fillStyle = 'rgba(3, 7, 17, 0.72)';
  ctx.fillRect(0, 0, CONFIG.canvasWidth, CONFIG.canvasHeight);

  const x = 230;
  const y = 92;
  const w = CONFIG.canvasWidth - 460;
  const h = 536;
  drawPanel(ctx, x, y, w, h, 'rgba(255, 198, 92, 0.62)', 'rgba(8, 16, 33, 0.96)');

  const station = world.dockedStation ?? world.galaxy.homeStation;
  const ship = world.ship;
  const stats = getShipStats(ship);

  ctx.font = '700 22px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#ffd57e';
  ctx.fillText(`${station.name.toUpperCase()} — ORBITAL DOCK`, x + 28, y + 40);

  ctx.font = '700 18px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffe074';
  ctx.fillText(`CREDITS: ${ship.credits} cr`, x + w - 28, y + 40);
  ctx.textAlign = 'left';

  ctx.font = '600 13px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#7bf2d2';
  ctx.fillText(world.dockSaleSummary || 'Cargo manifest checked — dock services online.', x + 28, y + 72);

  ctx.fillStyle = '#9ac0e8';
  ctx.fillText(
    `Hull ${Math.ceil(ship.hull)}/${ship.maxHull}  ·  Fuel ${Math.ceil(ship.fuel)}/${stats.maxFuel}  ·  Cargo Cap ${stats.cargoCapacity}  ·  Press 1–7 to buy · E / Esc to undock`,
    x + 28,
    y + 100,
  );

  ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#6ce2ff';
  ctx.fillText('STATION SERVICES & SHIPYARD UPGRADES', x + 28, y + 132);

  const items = [
    {
      key: '1',
      title: 'Refuel Tank',
      detail: `${Math.max(0, Math.ceil(stats.maxFuel - ship.fuel))} units needed (${CONFIG.dock.fuelPricePerUnit} cr / unit)`,
      costText: `${Math.max(0, Math.ceil(stats.maxFuel - ship.fuel)) * CONFIG.dock.fuelPricePerUnit} cr`,
      owned: Math.ceil(ship.fuel) >= stats.maxFuel,
      ownedLabel: 'FULL',
      affordable: ship.credits >= CONFIG.dock.fuelPricePerUnit,
    },
    {
      key: '2',
      title: 'Hull Repair',
      detail: `${Math.max(0, Math.ceil(ship.maxHull - ship.hull))} hp needed (${CONFIG.dock.repairPricePerPoint} cr / hp)`,
      costText: `${Math.max(0, Math.ceil(ship.maxHull - ship.hull)) * CONFIG.dock.repairPricePerPoint} cr`,
      owned: Math.ceil(ship.hull) >= ship.maxHull,
      ownedLabel: 'INTACT',
      affordable: ship.credits >= CONFIG.dock.repairPricePerPoint,
    },
    ...CONFIG.dock.upgrades.map((u) => ({
      key: u.key,
      title: u.name,
      detail: u.effect,
      costText: `${u.cost} cr`,
      owned: Boolean(ship.upgrades[u.id]),
      ownedLabel: 'OWNED',
      affordable: ship.credits >= u.cost,
    })),
  ];

  const rects = getDockRowRects();
  items.forEach((item, idx) => {
    const r = rects[idx];
    const isFlashing = world.dockFlash?.key === item.key;
    const shakeX = isFlashing ? Math.sin(world.dockFlash.timer * 50) * 6 : 0;

    drawPanel(
      ctx,
      r.x + shakeX,
      r.y,
      r.w,
      r.h,
      isFlashing
        ? '#ff5c5c'
        : item.owned
          ? 'rgba(112, 240, 192, 0.5)'
          : 'rgba(86, 226, 255, 0.34)',
      item.owned ? 'rgba(14, 38, 36, 0.85)' : 'rgba(12, 23, 46, 0.92)',
    );

    ctx.font = '700 13px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#56e2ff';
    ctx.fillText(`[${item.key}]`, r.x + 14 + shakeX, r.y + 27);

    ctx.fillStyle = '#edf6ff';
    ctx.fillText(item.title, r.x + 48 + shakeX, r.y + 27);

    ctx.font = '500 12px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#9bb8d8';
    ctx.fillText(item.detail, r.x + 225 + shakeX, r.y + 27);

    ctx.textAlign = 'right';
    ctx.font = '700 13px "Segoe UI", system-ui, sans-serif';
    if (item.owned) {
      ctx.fillStyle = '#73f5c4';
      ctx.fillText(item.ownedLabel, r.x + r.w - 16 + shakeX, r.y + 27);
    } else {
      ctx.fillStyle = isFlashing || !item.affordable ? '#ff7d7d' : '#ffd670';
      ctx.fillText(item.costText, r.x + r.w - 16 + shakeX, r.y + 27);
    }
    ctx.textAlign = 'left';
  });

  ctx.restore();
}

function drawTitleOverlay(ctx) {
  ctx.save();
  ctx.fillStyle = 'rgba(4, 8, 20, 0.68)';
  ctx.fillRect(0, 0, CONFIG.canvasWidth, CONFIG.canvasHeight);

  const w = 680;
  const h = 420;
  const x = (CONFIG.canvasWidth - w) * 0.5;
  const y = (CONFIG.canvasHeight - h) * 0.5;
  drawPanel(ctx, x, y, w, h, 'rgba(86, 226, 255, 0.65)', 'rgba(7, 15, 32, 0.94)');

  ctx.textAlign = 'center';
  ctx.font = '800 34px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#7bf0ff';
  ctx.fillText('STARFALL CARTOGRAPHER', CONFIG.canvasWidth * 0.5, y + 66);

  ctx.font = '600 14px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#ffcf70';
  ctx.fillText('DEEP SPACE SURVEY & RELIC EXPEDITION', CONFIG.canvasWidth * 0.5, y + 96);

  ctx.textAlign = 'left';
  ctx.font = '500 14px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#d7ebff';
  const lines = [
    '• Launch from Meridian Dock into a seeded 28-system frontier.',
    '• Chart at least 12 star systems & recover 3 relics from the 3 farthest systems.',
    '• Hold E near planets to scan findings, harvest ore, or scoop gas giant fuel.',
    '• Dock at orbital stations to sell cargo & install ship upgrades (keys 1–7).',
    '• Watch for radiation nebulae, asteroid belts, and cargo-hunting pirates.',
    '',
    'CONTROLS: WASD/Arrows Thrust · Shift Boost · Click Autopilot · Space Blaster',
    '          E Scan/Harvest/Dock · M Star Map · P Pause',
  ];
  lines.forEach((line, idx) => {
    ctx.fillText(line, x + 44, y + 142 + idx * 25);
  });

  const btnW = 240;
  const btnH = 44;
  const btnX = CONFIG.canvasWidth * 0.5 - btnW * 0.5;
  const btnY = y + h - 68;
  drawPanel(ctx, btnX, btnY, btnW, btnH, '#56e2ff', '#113056');
  ctx.textAlign = 'center';
  ctx.font = '700 15px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText('LAUNCH EXPEDITION [ENTER]', CONFIG.canvasWidth * 0.5, btnY + 27);
  ctx.restore();
}

function drawPauseOrEndOverlay(ctx, world) {
  ctx.save();
  ctx.fillStyle = 'rgba(4, 8, 20, 0.72)';
  ctx.fillRect(0, 0, CONFIG.canvasWidth, CONFIG.canvasHeight);

  if (world.mode === 'paused') {
    const w = 420;
    const h = 170;
    const x = (CONFIG.canvasWidth - w) * 0.5;
    const y = (CONFIG.canvasHeight - h) * 0.5;
    drawPanel(ctx, x, y, w, h, '#56e2ff', 'rgba(8, 16, 33, 0.95)');
    ctx.textAlign = 'center';
    ctx.font = '700 26px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#70eeff';
    ctx.fillText('MISSION PAUSED', CONFIG.canvasWidth * 0.5, y + 66);
    ctx.font = '500 14px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#d7ebff';
    ctx.fillText('Press P or Esc to resume flight', CONFIG.canvasWidth * 0.5, y + 112);
    ctx.restore();
    return;
  }

  const won = world.mode === 'won';
  const score = computeScore(world);
  const w = 540;
  const h = 340;
  const x = (CONFIG.canvasWidth - w) * 0.5;
  const y = (CONFIG.canvasHeight - h) * 0.5;
  drawPanel(ctx, x, y, w, h, won ? '#ffe074' : '#ff6464', 'rgba(7, 14, 30, 0.96)');

  ctx.textAlign = 'center';
  ctx.font = '800 28px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = won ? '#ffe074' : '#ff7474';
  ctx.fillText(won ? 'EXPEDITION COMPLETE' : 'SHIP LOST IN DEEP SPACE', CONFIG.canvasWidth * 0.5, y + 54);

  ctx.font = '500 14px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#cfe6ff';
  ctx.fillText(
    won
      ? 'Charts and all 3 relics delivered to Meridian Dock.'
      : 'Hull integrity reached zero before returning home.',
    CONFIG.canvasWidth * 0.5,
    y + 84,
  );

  const rows = [
    [`Systems Charted (${world.chartedCount} × 100)`, `+${score.systemsScore}`],
    [`Relics Recovered (${world.ship.relics} × 500)`, `+${score.relicsScore}`],
    [`Discoveries Logged (${world.discoveriesCount} × 40)`, `+${score.discoveriesScore}`],
    [`Elapsed Time (${Math.floor(world.elapsed)}s × -1)`, `-${score.timePenalty}`],
  ];

  ctx.textAlign = 'left';
  ctx.font = '600 14px "Segoe UI", system-ui, sans-serif';
  rows.forEach(([label, val], idx) => {
    const ry = y + 132 + idx * 30;
    ctx.fillStyle = '#bcd8f7';
    ctx.fillText(label, x + 56, ry);
    ctx.textAlign = 'right';
    ctx.fillStyle = val.startsWith('-') ? '#ff9494' : '#7bf5cb';
    ctx.fillText(val, x + w - 56, ry);
    ctx.textAlign = 'left';
  });

  ctx.strokeStyle = 'rgba(116, 206, 255, 0.35)';
  ctx.beginPath();
  ctx.moveTo(x + 56, y + 248);
  ctx.lineTo(x + w - 56, y + 248);
  ctx.stroke();

  ctx.font = '800 18px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText('FINAL SCORE', x + 56, y + 280);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffe074';
  ctx.fillText(`${score.total}`, x + w - 56, y + 280);

  ctx.textAlign = 'center';
  ctx.font = '600 13px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#70eeff';
  ctx.fillText('Press R to launch a new expedition', CONFIG.canvasWidth * 0.5, y + 316);
  ctx.restore();
}

export function renderWorld(ctx, world, stageTime) {
  const offsetX = world.cameraOffset?.x ?? 0;
  const offsetY = world.cameraOffset?.y ?? 0;
  const camX = clamp(
    world.ship.x - CONFIG.canvasWidth * 0.5 + offsetX,
    0,
    CONFIG.worldWidth - CONFIG.canvasWidth,
  );
  const camY = clamp(
    world.ship.y - CONFIG.canvasHeight * 0.5 + offsetY,
    0,
    CONFIG.worldHeight - CONFIG.canvasHeight,
  );

  drawBackground(ctx, camX, camY, stageTime);
  drawHazards(ctx, world, camX, camY, stageTime);
  drawSystemsAndPlanets(ctx, world, camX, camY, stageTime);
  drawCourseAndScanOverlay(ctx, world, camX, camY, stageTime);
  drawEntities(ctx, world, camX, camY, stageTime);
  drawOffscreenCourseArrow(ctx, world, camX, camY);

  if (world.mode !== 'title') {
    drawHud(ctx, world, stageTime);
  }
  if (world.mode === 'map') {
    drawStarMapOverlay(ctx, world, stageTime);
  } else if (world.mode === 'dock') {
    drawDockOverlay(ctx, world);
  } else if (world.mode === 'title') {
    drawTitleOverlay(ctx);
  } else if (world.mode === 'paused' || world.mode === 'won' || world.mode === 'lost') {
    drawPauseOrEndOverlay(ctx, world);
  }
}
