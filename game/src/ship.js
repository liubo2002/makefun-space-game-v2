import { CONFIG } from './config.js';
import { clamp, dist } from './random.js';

export function createShip(x, y) {
  return {
    x,
    y,
    vx: 0,
    vy: 0,
    angle: -Math.PI * 0.25,
    radius: CONFIG.ship.radius,
    fuel: CONFIG.ship.maxFuel,
    maxFuel: CONFIG.ship.maxFuel,
    hull: CONFIG.ship.maxHull,
    maxHull: CONFIG.ship.maxHull,
    credits: CONFIG.ship.startingCredits,
    cargo: [],
    cargoCapacity: CONFIG.ship.cargoCapacity,
    dataCount: 0,
    relics: 0,
    upgrades: {
      longhaulTank: false,
      ionweaveEngine: false,
      deepfieldScanner: false,
      aegisShield: false,
      cargoLattice: false,
    },
    thrustLevel: 0,
    boosting: false,
    scoopingFuel: false,
    blasterCooldown: 0,
    zeroFuelTime: 0,
    autopilot: null,
  };
}

export function getShipStats(ship) {
  const thrustMult = ship.upgrades.ionweaveEngine ? 1.3 : 1.0;
  const burnMult = ship.upgrades.ionweaveEngine ? 0.8 : 1.0;
  const scanRange = CONFIG.exploration.scanRange * (ship.upgrades.deepfieldScanner ? 1.7 : 1.0);
  const scanDuration = CONFIG.exploration.scanDuration * (ship.upgrades.deepfieldScanner ? 0.6 : 1.0);
  const damageMult = ship.upgrades.aegisShield ? 0.5 : 1.0;
  const maxFuel = CONFIG.ship.maxFuel + (ship.upgrades.longhaulTank ? 45 : 0);
  const cargoCapacity = CONFIG.ship.cargoCapacity + (ship.upgrades.cargoLattice ? 5 : 0);

  return {
    thrust: CONFIG.ship.baseThrust * thrustMult,
    burnMult,
    scanRange,
    scanDuration,
    damageMult,
    maxFuel,
    cargoCapacity,
  };
}

export function getCargoCount(ship) {
  return ship.cargo.reduce((sum, item) => sum + item.units, 0);
}

export function updateShipFlight(ship, controls, dt) {
  const stats = getShipStats(ship);
  ship.maxFuel = stats.maxFuel;
  ship.cargoCapacity = stats.cargoCapacity;
  ship.blasterCooldown = Math.max(0, ship.blasterCooldown - dt);

  let ax = controls.thrustX;
  let ay = controls.thrustY;
  const manualActive = ax !== 0 || ay !== 0;

  if (manualActive) {
    ship.autopilot = null;
  } else if (ship.autopilot) {
    const d = dist(ship.x, ship.y, ship.autopilot.x, ship.autopilot.y);
    if (d <= CONFIG.ship.autopilotArriveRadius) {
      ship.autopilot = null;
    } else {
      const dx = (ship.autopilot.x - ship.x) / d;
      const dy = (ship.autopilot.y - ship.y) / d;
      const desiredSpeed = d < CONFIG.ship.autopilotSlowRadius
        ? (d / CONFIG.ship.autopilotSlowRadius) * 190
        : 280;
      const dvx = dx * desiredSpeed - ship.vx;
      const dvy = dy * desiredSpeed - ship.vy;
      const dvMag = Math.hypot(dvx, dvy);
      if (dvMag > 8) {
        ax = dvx / dvMag;
        ay = dvy / dvMag;
      }
    }
  }

  const inputMag = Math.hypot(ax, ay);
  const wantsBoost = controls.boost && manualActive;
  let actualThrust = 0;

  if (inputMag > 0.01 && ship.fuel > 0) {
    const nx = ax / inputMag;
    const ny = ay / inputMag;
    const boostMul = wantsBoost ? CONFIG.ship.boostThrustMultiplier : 1;
    const burnMul = (wantsBoost ? CONFIG.ship.boostBurnMultiplier : 1) * stats.burnMult;

    const accel = stats.thrust * boostMul;
    ship.vx += nx * accel * dt;
    ship.vy += ny * accel * dt;

    const fuelNeeded = CONFIG.ship.fuelBurnPerSec * burnMul * dt;
    ship.fuel = Math.max(0, ship.fuel - fuelNeeded);

    actualThrust = wantsBoost ? 1.5 : 1.0;
    ship.boosting = wantsBoost;
  } else {
    ship.boosting = false;
  }

  ship.thrustLevel = actualThrust;

  // Drift damping (~40% velocity decay per second).
  const retention = Math.pow(CONFIG.ship.velocityRetentionPerSec, dt);
  ship.vx *= retention;
  ship.vy *= retention;

  const speed = Math.hypot(ship.vx, ship.vy);
  const speedCap = ship.boosting ? CONFIG.ship.boostMaxSpeed : CONFIG.ship.maxSpeed;
  if (speed > speedCap) {
    const scale = speedCap / speed;
    ship.vx *= scale;
    ship.vy *= scale;
  }

  ship.x = clamp(ship.x + ship.vx * dt, 44, CONFIG.worldWidth - 44);
  ship.y = clamp(ship.y + ship.vy * dt, 44, CONFIG.worldHeight - 44);

  // Nose turns toward velocity heading (or thrust vector if nearly stationary).
  if (speed > 14) {
    const targetAngle = Math.atan2(ship.vy, ship.vx);
    const diff = Math.atan2(Math.sin(targetAngle - ship.angle), Math.cos(targetAngle - ship.angle));
    ship.angle += diff * Math.min(1, dt * 10);
  } else if (inputMag > 0.01 && ship.fuel > 0) {
    const targetAngle = Math.atan2(ay, ax);
    const diff = Math.atan2(Math.sin(targetAngle - ship.angle), Math.cos(targetAngle - ship.angle));
    ship.angle += diff * Math.min(1, dt * 10);
  }

  if (ship.fuel <= 0.001) {
    ship.zeroFuelTime += dt;
  } else {
    ship.zeroFuelTime = 0;
  }
}

export function tryFireBlaster(ship, bolts) {
  if (ship.blasterCooldown > 0) return false;
  ship.blasterCooldown = CONFIG.ship.blasterCooldown;
  const noseX = ship.x + Math.cos(ship.angle) * (ship.radius + 8);
  const noseY = ship.y + Math.sin(ship.angle) * (ship.radius + 8);
  bolts.push({
    x: noseX,
    y: noseY,
    vx: ship.vx * 0.35 + Math.cos(ship.angle) * CONFIG.ship.boltSpeed,
    vy: ship.vy * 0.35 + Math.sin(ship.angle) * CONFIG.ship.boltSpeed,
    life: CONFIG.ship.boltLifetime,
    fromPlayer: true,
  });
  return true;
}

export function updateBolts(bolts, dt) {
  for (let i = bolts.length - 1; i >= 0; i--) {
    const bolt = bolts[i];
    bolt.x += bolt.vx * dt;
    bolt.y += bolt.vy * dt;
    bolt.life -= dt;
    if (
      bolt.life <= 0 ||
      bolt.x < 0 ||
      bolt.x > CONFIG.worldWidth ||
      bolt.y < 0 ||
      bolt.y > CONFIG.worldHeight
    ) {
      bolts.splice(i, 1);
    }
  }
}
