import { CONFIG } from './config.js';
import { generateGalaxy } from './galaxy.js';
import { clamp, dist, formatMissionTime } from './random.js';
import {
  createShip,
  getCargoCount,
  getShipStats,
  tryFireBlaster,
  updateBolts,
  updateShipFlight,
} from './ship.js';

function directionLabel(dx, dy) {
  const angle = Math.atan2(dy, dx);
  const dirs = ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE'];
  const idx = Math.round(((angle + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 4)) % 8;
  return dirs[idx];
}

function spawnInitialPirates(galaxy) {
  const pirates = [];
  let idx = 0;
  for (const sys of galaxy.systems) {
    if (sys.isHome || sys.distanceRatio < 0.28) continue;
    if (idx % 2 === 0) {
      const angle = (idx * 2.1) % (Math.PI * 2);
      pirates.push({
        id: `pirate-${idx}`,
        x: sys.x + Math.cos(angle) * 185,
        y: sys.y + Math.sin(angle) * 185,
        homeX: sys.x,
        homeY: sys.y,
        vx: 0,
        vy: 0,
        angle: angle + Math.PI * 0.5,
        radius: 13,
        hits: 0,
        state: 'patrol',
        attackCooldown: 0,
        flashTimer: 0,
      });
    }
    idx++;
  }
  return pirates;
}

export function createWorld(seed = CONFIG.defaultSeed, hooks = {}) {
  const galaxy = generateGalaxy(seed);
  const home = galaxy.homeStation;
  const ship = createShip(home.x + 62, home.y - 36);

  const world = {
    seed,
    galaxy,
    ship,
    mode: 'title',
    elapsed: 0,
    chartedCount: galaxy.systems.filter((s) => s.charted).length,
    discoveriesCount: 0,
    log: [
      {
        time: '00:00',
        text: `Undocked standby at ${home.name}. Chart 12 systems & recover 3 relics.`,
        kind: 'info',
      },
    ],
    banner: null,
    scanState: null,
    nearbyPrompt: null,
    course: null,
    dockedStation: null,
    dockSaleSummary: '',
    dockFlash: null,
    pirates: spawnInitialPirates(galaxy),
    bolts: [],
    enemyBolts: [],
    particles: [],
    warnings: {
      radiation: false,
      asteroid: false,
      pirate: false,
      lowHull: false,
      lowFuel: false,
    },
    hullFlashTimer: 0,
    hazardLogCooldown: 0,
    pirateLogCooldown: 0,
    hooks,
  };

  return world;
}

export function addLogEntry(world, text, kind = 'info') {
  world.log.unshift({
    time: formatMissionTime(world.elapsed),
    text,
    kind,
  });
  if (world.log.length > 24) {
    world.log.length = 24;
  }
}

export function announceStatus(world, message) {
  if (world.hooks?.onAnnounce) {
    world.hooks.onAnnounce(message);
  }
}

export function playSound(world, name) {
  if (world.hooks?.onSound) {
    world.hooks.onSound(name);
  }
}

export function showBanner(world, title, subtitle, kind = 'discovery') {
  world.banner = {
    title,
    subtitle,
    kind,
    timer: CONFIG.exploration.bannerDuration,
    maxTimer: CONFIG.exploration.bannerDuration,
  };
}

export function computeFuelEstimate(ship, targetX, targetY) {
  const stats = getShipStats(ship);
  const distance = dist(ship.x, ship.y, targetX, targetY);
  const avgCruiseSpeed = 245 * (ship.upgrades.ionweaveEngine ? 1.15 : 1);
  return Math.max(1, Math.ceil((distance / avgCruiseSpeed) * CONFIG.ship.fuelBurnPerSec * stats.burnMult));
}

export function plotCourseToSystem(world, system) {
  world.course = {
    targetType: 'system',
    id: system.id,
    name: system.name,
    x: system.x,
    y: system.y,
    fuelEstimate: computeFuelEstimate(world.ship, system.x, system.y),
  };
  addLogEntry(world, `Course plotted to ${system.name} (~${world.course.fuelEstimate} fuel).`, 'nav');
}

export function plotCourseToPoint(world, x, y, label = 'Waypoint') {
  const clampedX = clamp(x, 60, CONFIG.worldWidth - 60);
  const clampedY = clamp(y, 60, CONFIG.worldHeight - 60);
  world.ship.autopilot = { x: clampedX, y: clampedY };
  world.course = {
    targetType: 'point',
    id: 'waypoint',
    name: label,
    x: clampedX,
    y: clampedY,
    fuelEstimate: computeFuelEstimate(world.ship, clampedX, clampedY),
  };
}

export function computeScore(world) {
  const systemsScore = world.chartedCount * CONFIG.mission.scorePerSystem;
  const relicsScore = world.ship.relics * CONFIG.mission.scorePerRelic;
  const discoveriesScore = world.discoveriesCount * CONFIG.mission.scorePerDiscovery;
  const timePenalty = Math.floor(world.elapsed) * CONFIG.mission.scorePenaltyPerSecond;
  const total = Math.max(0, systemsScore + relicsScore + discoveriesScore - timePenalty);
  return {
    systemsScore,
    relicsScore,
    discoveriesScore,
    timePenalty,
    total,
  };
}

export function getCurrentObjective(world) {
  const { requiredSystems, requiredRelics, homeStationName } = CONFIG.mission;
  if (world.mode === 'won') return 'Expedition complete — archives secured.';
  if (world.mode === 'lost') return 'Hull lost — rescue beacon offline.';
  if (world.chartedCount >= requiredSystems && world.ship.relics >= requiredRelics) {
    return `Return to ${homeStationName} and dock (E) to complete expedition`;
  }
  if (world.ship.relics < requiredRelics) {
    const hinted = world.galaxy.systems.find((s) => s.relicHinted && s.planets.some((p) => p.hasRelic && !p.relicRecovered));
    if (hinted) {
      return `Investigate hinted relic signal in ${hinted.name} (${world.ship.relics}/${requiredRelics} relics)`;
    }
    return `Chart ${requiredSystems} systems (${world.chartedCount}/${requiredSystems}) & seek 3 outer relics (${world.ship.relics}/${requiredRelics})`;
  }
  return `Chart remaining systems (${world.chartedCount}/${requiredSystems}) before returning home`;
}

function spawnParticles(world, x, y, color, count, speed = 75, life = 0.6) {
  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * i) / count + (world.elapsed * 3.7 % 1);
    const mag = speed * (0.45 + ((i * 37) % 10) / 14);
    world.particles.push({
      x,
      y,
      vx: Math.cos(angle) * mag,
      vy: Math.sin(angle) * mag,
      color,
      life,
      maxLife: life,
      size: 2.5 + (i % 3),
    });
  }
}

function chartSystem(world, sys, viaScan = false) {
  if (sys.charted) return;
  sys.charted = true;
  world.chartedCount = world.galaxy.systems.filter((s) => s.charted).length;
  addLogEntry(
    world,
    `Charted ${sys.name}${viaScan ? ' via planetary scan' : ''} (${world.chartedCount}/${CONFIG.mission.requiredSystems}).`,
    'chart',
  );
  announceStatus(world, `Charted system ${sys.name}.`);
}

function completePlanetScan(world, planet) {
  planet.scanned = true;
  const sys = world.galaxy.systems.find((s) => s.id === planet.systemId);
  if (sys) chartSystem(world, sys, true);

  world.discoveriesCount += planet.findings.length;

  for (const finding of planet.findings) {
    if (finding.kind === 'shard') {
      world.ship.dataCount += 1;
      finding.resolved = true;
      addLogEntry(world, `${planet.name}: ${finding.title} (+40 score).`, 'discovery');
    } else if (finding.kind === 'anomaly') {
      finding.resolved = true;
      const relicSystems = world.galaxy.systems.filter(
        (s) => s.hasRelic && s.planets.some((p) => p.hasRelic && !p.relicRecovered),
      );
      if (relicSystems.length > 0) {
        relicSystems.sort(
          (a, b) => dist(world.ship.x, world.ship.y, a.x, a.y) - dist(world.ship.x, world.ship.y, b.x, b.y),
        );
        const target = relicSystems[0];
        target.relicHinted = true;
        const dir = directionLabel(target.x - world.ship.x, target.y - world.ship.y);
        const d = Math.round(dist(world.ship.x, world.ship.y, target.x, target.y));
        addLogEntry(world, `Anomaly hint: relic signal ${dir} (~${d}u) in ${target.name}.`, 'relic');
      } else {
        addLogEntry(world, `${planet.name}: ${finding.title}.`, 'discovery');
      }
    } else if (finding.kind === 'life') {
      finding.resolved = true;
      addLogEntry(world, `${planet.name}: ${finding.title}.`, 'discovery');
    } else if (finding.kind === 'relic') {
      addLogEntry(world, `${planet.name}: ${finding.title}! Hold E to recover.`, 'relic');
    } else if (finding.kind === 'deposit') {
      addLogEntry(world, `${planet.name}: ${finding.title} (${finding.units}u @ ${planet.cargoValue} cr).`, 'discovery');
    }
  }

  const summary = planet.findings.map((f) => f.title).join(' · ');
  showBanner(world, `Survey Complete: ${planet.name}`, summary, planet.hasRelic ? 'relic' : 'discovery');
  playSound(world, 'discovery');
  announceStatus(world, `Scanned ${planet.name}: ${summary}`);
  spawnParticles(world, planet.x, planet.y, planet.colorScheme.rimColor, 14, 90, 0.75);
}

function addCargo(world, name, units, unitValue, planetId) {
  const existing = world.ship.cargo.find((c) => c.name === name && c.unitValue === unitValue);
  if (existing) {
    existing.units += units;
  } else {
    world.ship.cargo.push({ name, units, unitValue, planetId });
  }
}

function completePlanetHarvest(world, planet) {
  const deposit = planet.findings.find((f) => f.kind === 'deposit' && !f.resolved);
  if (!deposit) return;
  const stats = getShipStats(world.ship);
  const spaceLeft = stats.cargoCapacity - getCargoCount(world.ship);
  if (spaceLeft <= 0) return;

  const taken = Math.min(spaceLeft, deposit.units);
  addCargo(world, planet.cargoName, taken, planet.cargoValue, planet.id);
  deposit.units -= taken;
  if (deposit.units <= 0) {
    deposit.resolved = true;
    planet.harvested = true;
  }
  addLogEntry(world, `Harvested ${taken}x ${planet.cargoName} (${planet.cargoValue} cr/u).`, 'harvest');
  showBanner(world, `Harvested ${planet.cargoName}`, `+${taken} cargo (${planet.cargoValue} cr/u at docks)`, 'harvest');
  playSound(world, 'harvest');
  announceStatus(world, `Harvested ${taken} units of ${planet.cargoName}.`);
  spawnParticles(world, world.ship.x, world.ship.y, '#72ffd8', 16, 110, 0.7);
}

function completeRelicRecovery(world, planet) {
  if (!planet.hasRelic || planet.relicRecovered) return;
  planet.relicRecovered = true;
  world.ship.relics += 1;
  const relicFinding = planet.findings.find((f) => f.kind === 'relic');
  if (relicFinding) relicFinding.resolved = true;

  addLogEntry(
    world,
    `Relic recovered on ${planet.name}! (${world.ship.relics}/${CONFIG.mission.requiredRelics})`,
    'relic',
  );
  showBanner(
    world,
    `Relic Recovered (${world.ship.relics}/${CONFIG.mission.requiredRelics})`,
    `Ancient artifact secured from ${planet.name}`,
    'relic',
  );
  playSound(world, 'discovery');
  announceStatus(world, `Relic recovered from ${planet.name}. ${world.ship.relics} of 3 secured.`);
  spawnParticles(world, planet.x, planet.y, '#ffe074', 22, 130, 0.9);
}

export function dockAtStation(world, station) {
  const ship = world.ship;
  ship.vx = 0;
  ship.vy = 0;
  ship.autopilot = null;
  ship.zeroFuelTime = 0;
  world.scanState = null;

  let earned = 0;
  let soldUnits = 0;
  for (const item of ship.cargo) {
    earned += item.units * item.unitValue;
    soldUnits += item.units;
  }
  ship.cargo = [];
  ship.credits += earned;

  world.dockedStation = station;
  world.dockSaleSummary = soldUnits > 0
    ? `Auto-sold ${soldUnits} cargo unit${soldUnits > 1 ? 's' : ''} for +${earned} cr`
    : 'No cargo to offload';

  if (soldUnits > 0) {
    addLogEntry(world, `Docked at ${station.name}. Sold ${soldUnits}u cargo for +${earned} cr.`, 'dock');
  } else {
    addLogEntry(world, `Docked at ${station.name}.`, 'dock');
  }
  playSound(world, 'dock');

  if (
    station.isHome &&
    world.chartedCount >= CONFIG.mission.requiredSystems &&
    ship.relics >= CONFIG.mission.requiredRelics
  ) {
    world.mode = 'won';
    addLogEntry(world, 'Expedition successful! Charts and relics delivered to Meridian Dock.', 'relic');
    announceStatus(world, 'Mission complete! Returned to Meridian Dock with 3 relics.');
    return;
  }

  world.mode = 'dock';
  announceStatus(world, `Docked at ${station.name}. ${world.dockSaleSummary}.`);
}

export function triggerDockPurchase(world, slotNumber) {
  if (world.mode !== 'dock' || !world.dockedStation) return false;
  const ship = world.ship;
  const stats = getShipStats(ship);

  const failFlash = (key) => {
    world.dockFlash = { key, timer: 0.48 };
    playSound(world, 'alarm');
    return false;
  };

  if (slotNumber === 1) {
    const missing = Math.ceil(stats.maxFuel - ship.fuel);
    if (missing <= 0) return false;
    const affordable = Math.min(missing, Math.floor(ship.credits / CONFIG.dock.fuelPricePerUnit));
    if (affordable <= 0) return failFlash('1');
    const cost = affordable * CONFIG.dock.fuelPricePerUnit;
    ship.credits -= cost;
    ship.fuel = Math.min(stats.maxFuel, ship.fuel + affordable);
    playSound(world, 'dock');
    return true;
  }

  if (slotNumber === 2) {
    const missing = Math.ceil(ship.maxHull - ship.hull);
    if (missing <= 0) return false;
    const affordable = Math.min(missing, Math.floor(ship.credits / CONFIG.dock.repairPricePerPoint));
    if (affordable <= 0) return failFlash('2');
    const cost = affordable * CONFIG.dock.repairPricePerPoint;
    ship.credits -= cost;
    ship.hull = Math.min(ship.maxHull, ship.hull + affordable);
    playSound(world, 'dock');
    return true;
  }

  const upgradeIndex = slotNumber - 3;
  const upgrade = CONFIG.dock.upgrades[upgradeIndex];
  if (!upgrade) return false;
  if (ship.upgrades[upgrade.id]) return false;
  if (ship.credits < upgrade.cost) return failFlash(upgrade.key);

  ship.credits -= upgrade.cost;
  ship.upgrades[upgrade.id] = true;
  const updatedStats = getShipStats(ship);
  ship.maxFuel = updatedStats.maxFuel;
  ship.cargoCapacity = updatedStats.cargoCapacity;
  if (upgrade.id === 'longhaulTank') {
    ship.fuel = Math.min(ship.maxFuel, ship.fuel + 25);
  }
  addLogEntry(world, `Installed ${upgrade.name} (${upgrade.cost} cr).`, 'dock');
  playSound(world, 'discovery');
  return true;
}

function updateInteractions(world, controls, dt) {
  const ship = world.ship;
  const stats = getShipStats(ship);
  const speed = Math.hypot(ship.vx, ship.vy);

  // Nearest station check.
  let nearStation = null;
  let bestStationDist = Infinity;
  for (const sys of world.galaxy.systems) {
    if (!sys.station) continue;
    const d = dist(ship.x, ship.y, sys.station.x, sys.station.y);
    if (d <= CONFIG.exploration.dockRange && d < bestStationDist) {
      nearStation = sys.station;
      bestStationDist = d;
    }
  }

  if (nearStation) {
    if (speed <= CONFIG.exploration.dockMaxSpeed) {
      world.nearbyPrompt = `Press E to dock at ${nearStation.name}`;
      if (controls.justPressedE) {
        dockAtStation(world, nearStation);
        return;
      }
    } else {
      world.nearbyPrompt = `Slow down to dock at ${nearStation.name}`;
    }
  } else {
    world.nearbyPrompt = null;
  }

  // Nearest planet within scan range.
  let targetPlanet = null;
  let bestPlanetDist = Infinity;
  for (const planet of world.galaxy.planets) {
    const d = dist(ship.x, ship.y, planet.x, planet.y);
    if (d <= planet.radius + stats.scanRange && d < bestPlanetDist) {
      targetPlanet = planet;
      bestPlanetDist = d;
    }
  }

  // Gas giant fuel scooping.
  ship.scoopingFuel = false;
  if (targetPlanet && targetPlanet.type === 'gas giant' && bestPlanetDist <= targetPlanet.radius + CONFIG.ship.gasGiantScoopMargin) {
    if (ship.fuel < stats.maxFuel) {
      ship.fuel = Math.min(stats.maxFuel, ship.fuel + CONFIG.ship.gasGiantScoopPerSec * dt);
      ship.scoopingFuel = true;
    }
  }

  if (!targetPlanet) {
    world.scanState = null;
    return;
  }

  const deposit = targetPlanet.findings.find((f) => f.kind === 'deposit' && !f.resolved);
  const canHarvest = targetPlanet.scanned && deposit && getCargoCount(ship) < stats.cargoCapacity;
  const canRecoverRelic = targetPlanet.scanned && targetPlanet.hasRelic && !targetPlanet.relicRecovered;

  let actionMode = null;
  if (!targetPlanet.scanned) {
    actionMode = 'scan';
    if (!world.nearbyPrompt) world.nearbyPrompt = `Hold E to scan ${targetPlanet.name}`;
  } else if (canRecoverRelic) {
    actionMode = 'relic';
    if (!world.nearbyPrompt) world.nearbyPrompt = `Hold E to recover Relic on ${targetPlanet.name}`;
  } else if (canHarvest) {
    actionMode = 'harvest';
    if (!world.nearbyPrompt) world.nearbyPrompt = `Hold E to harvest ${targetPlanet.cargoName}`;
  } else if (targetPlanet.scanned && deposit && getCargoCount(ship) >= stats.cargoCapacity) {
    if (!world.nearbyPrompt) world.nearbyPrompt = `Cargo hold full (${getCargoCount(ship)}/${stats.cargoCapacity})`;
  }

  if (!controls.holdE || !actionMode) {
    world.scanState = null;
    return;
  }

  const duration = actionMode === 'scan' ? stats.scanDuration : CONFIG.exploration.harvestDuration;
  if (!world.scanState || world.scanState.planetId !== targetPlanet.id || world.scanState.mode !== actionMode) {
    world.scanState = {
      planetId: targetPlanet.id,
      planetName: targetPlanet.name,
      mode: actionMode,
      progress: 0,
      pingAccumulator: 0,
    };
    playSound(world, 'scan');
  }

  world.scanState.progress += dt / duration;
  world.scanState.pingAccumulator += dt;
  if (world.scanState.pingAccumulator >= 0.45) {
    world.scanState.pingAccumulator = 0;
    playSound(world, actionMode === 'harvest' ? 'harvest' : 'scan');
    if (actionMode === 'harvest') {
      spawnParticles(world, targetPlanet.x, targetPlanet.y, '#78ffdb', 4, 55, 0.45);
    }
  }

  if (world.scanState.progress >= 1) {
    const finishedMode = actionMode;
    world.scanState = null;
    if (finishedMode === 'scan') completePlanetScan(world, targetPlanet);
    else if (finishedMode === 'relic') completeRelicRecovery(world, targetPlanet);
    else if (finishedMode === 'harvest') completePlanetHarvest(world, targetPlanet);
  }
}

function applyHullDamage(world, amount, reason) {
  if (amount <= 0) return;
  world.ship.hull = Math.max(0, world.ship.hull - amount);
  world.hullFlashTimer = 0.32;
  if (world.ship.hull <= 0 && world.mode !== 'lost') {
    world.mode = 'lost';
    playSound(world, 'explosion');
    spawnParticles(world, world.ship.x, world.ship.y, '#ff7744', 36, 190, 1.1);
    addLogEntry(world, `Hull breached (${reason}). Ship lost.`, 'warning');
    announceStatus(world, `Mission failed: hull reached zero due to ${reason}.`);
  }
}

function updateHazardsAndPirates(world, dt) {
  const ship = world.ship;
  const stats = getShipStats(ship);
  const speed = Math.hypot(ship.vx, ship.vy);

  world.warnings.radiation = false;
  world.warnings.asteroid = false;
  world.warnings.pirate = false;
  world.warnings.lowHull = ship.hull <= 35;
  world.warnings.lowFuel = ship.fuel <= 14;
  world.hazardLogCooldown = Math.max(0, world.hazardLogCooldown - dt);
  world.pirateLogCooldown = Math.max(0, world.pirateLogCooldown - dt);

  for (const nebula of world.galaxy.nebulae) {
    if (dist(ship.x, ship.y, nebula.x, nebula.y) <= nebula.radius) {
      world.warnings.radiation = true;
      applyHullDamage(world, CONFIG.hazards.radiationDamagePerSec * stats.damageMult * dt, 'radiation');
      if (world.hazardLogCooldown <= 0) {
        addLogEntry(world, `Warning: Radiation spike inside ${nebula.name}!`, 'warning');
        world.hazardLogCooldown = 4.5;
      }
      break;
    }
  }

  for (const field of world.galaxy.asteroidFields) {
    if (dist(ship.x, ship.y, field.x, field.y) <= field.radius) {
      if (speed > CONFIG.hazards.asteroidSafeSpeed) {
        world.warnings.asteroid = true;
        applyHullDamage(world, CONFIG.hazards.asteroidDamagePerSec * dt, 'asteroid impact');
        if (world.hazardLogCooldown <= 0) {
          addLogEntry(world, `Warning: Asteroid impacts in ${field.name} — cut speed!`, 'warning');
          world.hazardLogCooldown = 4.5;
        }
      }
      break;
    }
  }

  // Update pirates.
  const cargoCount = getCargoCount(ship);
  for (let i = world.pirates.length - 1; i >= 0; i--) {
    const pirate = world.pirates[i];
    pirate.attackCooldown = Math.max(0, pirate.attackCooldown - dt);
    pirate.flashTimer = Math.max(0, pirate.flashTimer - dt);
    const d = dist(pirate.x, pirate.y, ship.x, ship.y);

    if (pirate.state === 'patrol') {
      if (cargoCount >= CONFIG.hazards.pirateCargoThreshold && d <= CONFIG.hazards.pirateNoticeRange) {
        pirate.state = 'chase';
        if (world.pirateLogCooldown <= 0) {
          addLogEntry(world, 'Alert: Pirate raider locked onto your cargo hold!', 'warning');
          playSound(world, 'alarm');
          world.pirateLogCooldown = 6;
        }
      } else {
        const orbitAngle = world.elapsed * 0.45 + i * 1.3;
        const tx = pirate.homeX + Math.cos(orbitAngle) * 180;
        const ty = pirate.homeY + Math.sin(orbitAngle) * 180;
        const ang = Math.atan2(ty - pirate.y, tx - pirate.x);
        pirate.vx = Math.cos(ang) * 95;
        pirate.vy = Math.sin(ang) * 95;
        pirate.angle = ang;
      }
    } else if (pirate.state === 'chase') {
      world.warnings.pirate = true;
      const ang = Math.atan2(ship.y - pirate.y, ship.x - pirate.x);
      pirate.vx = Math.cos(ang) * CONFIG.hazards.pirateChaseSpeed;
      pirate.vy = Math.sin(ang) * CONFIG.hazards.pirateChaseSpeed;
      pirate.angle = ang;

      if (d <= pirate.radius + ship.radius + 6 && pirate.attackCooldown <= 0) {
        pirate.attackCooldown = CONFIG.hazards.pirateHitCooldown;
        applyHullDamage(world, CONFIG.hazards.pirateHitDamage * stats.damageMult, 'pirate attack');
        playSound(world, 'alarm');
      } else if (d <= CONFIG.hazards.pirateShootRange && pirate.attackCooldown <= 0) {
        pirate.attackCooldown = CONFIG.hazards.pirateHitCooldown;
        world.enemyBolts.push({
          x: pirate.x + Math.cos(ang) * 16,
          y: pirate.y + Math.sin(ang) * 16,
          vx: Math.cos(ang) * CONFIG.hazards.pirateProjectileSpeed,
          vy: Math.sin(ang) * CONFIG.hazards.pirateProjectileSpeed,
          life: 1.2,
        });
      }

      if (cargoCount < CONFIG.hazards.pirateCargoThreshold && d > 950) {
        pirate.state = 'patrol';
      }
    } else if (pirate.state === 'flee') {
      const ang = Math.atan2(pirate.y - ship.y, pirate.x - ship.x);
      pirate.vx = Math.cos(ang) * CONFIG.hazards.pirateFleeSpeed;
      pirate.vy = Math.sin(ang) * CONFIG.hazards.pirateFleeSpeed;
      pirate.angle = ang;
      if (d > 1400) {
        world.pirates.splice(i, 1);
        continue;
      }
    }

    pirate.x += pirate.vx * dt;
    pirate.y += pirate.vy * dt;

    // Player blaster hits against pirate.
    for (let b = world.bolts.length - 1; b >= 0; b--) {
      const bolt = world.bolts[b];
      if (dist(bolt.x, bolt.y, pirate.x, pirate.y) <= pirate.radius + 8) {
        world.bolts.splice(b, 1);
        pirate.hits += 1;
        pirate.flashTimer = 0.16;
        spawnParticles(world, pirate.x, pirate.y, '#ff9a52', 7, 110, 0.4);
        if (pirate.hits >= CONFIG.hazards.pirateHitsToDriveOff && pirate.state !== 'flee') {
          pirate.state = 'flee';
          addLogEntry(world, 'Pirate driven off by blaster fire!', 'info');
          playSound(world, 'explosion');
        }
        break;
      }
    }
  }

  // Update pirate enemy bolts.
  for (let i = world.enemyBolts.length - 1; i >= 0; i--) {
    const eb = world.enemyBolts[i];
    eb.x += eb.vx * dt;
    eb.y += eb.vy * dt;
    eb.life -= dt;
    if (dist(eb.x, eb.y, ship.x, ship.y) <= ship.radius + 6) {
      world.enemyBolts.splice(i, 1);
      applyHullDamage(world, CONFIG.hazards.pirateHitDamage * stats.damageMult, 'pirate blaster');
      playSound(world, 'alarm');
      spawnParticles(world, ship.x, ship.y, '#ff5c5c', 8, 95, 0.35);
      continue;
    }
    if (eb.life <= 0) {
      world.enemyBolts.splice(i, 1);
    }
  }
}

function checkRescueTow(world) {
  const ship = world.ship;
  if (ship.fuel > 0 || ship.zeroFuelTime < CONFIG.ship.rescueWaitSeconds) return;

  let nearest = world.galaxy.homeStation;
  let best = Infinity;
  for (const sys of world.galaxy.systems) {
    if (!sys.station) continue;
    const d = dist(ship.x, ship.y, sys.station.x, sys.station.y);
    if (d < best) {
      best = d;
      nearest = sys.station;
    }
  }

  const fee = Math.min(ship.credits, Math.round(ship.credits * CONFIG.ship.rescueFeeRate));
  ship.credits = Math.max(0, ship.credits - fee);
  ship.x = nearest.x + 54;
  ship.y = nearest.y - 26;
  ship.vx = 0;
  ship.vy = 0;
  ship.autopilot = null;
  ship.zeroFuelTime = 0;
  ship.fuel = Math.max(ship.fuel, CONFIG.ship.rescueEmergencyFuel);

  addLogEntry(world, `Rescue tow to ${nearest.name} (-${fee} cr fee).`, 'warning');
  showBanner(world, 'Emergency Rescue Tow', `Towed to ${nearest.name} · Fee ${fee} cr`, 'warning');
  playSound(world, 'dock');
  announceStatus(world, `Rescue tow brought ship to ${nearest.name}, charging ${fee} credits.`);
}

export function stepWorld(world, controls, dt) {
  if (world.dockFlash) {
    world.dockFlash.timer = Math.max(0, world.dockFlash.timer - dt);
    if (world.dockFlash.timer <= 0) world.dockFlash = null;
  }

  if (world.mode !== 'playing') return;

  world.elapsed += dt;
  world.hullFlashTimer = Math.max(0, world.hullFlashTimer - dt);

  if (world.banner) {
    world.banner.timer -= dt;
    if (world.banner.timer <= 0) world.banner = null;
  }

  for (let i = world.particles.length - 1; i >= 0; i--) {
    const p = world.particles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;
    if (p.life <= 0) world.particles.splice(i, 1);
  }

  updateShipFlight(world.ship, controls, dt);

  if (controls.fire) {
    if (tryFireBlaster(world.ship, world.bolts)) {
      playSound(world, 'blaster');
    }
  }
  updateBolts(world.bolts, dt);

  // Chart systems on entering chartRadius.
  for (const sys of world.galaxy.systems) {
    if (!sys.charted && dist(world.ship.x, world.ship.y, sys.x, sys.y) <= sys.chartRadius) {
      chartSystem(world, sys, false);
    }
  }

  // Update course fuel estimate dynamically.
  if (world.course) {
    world.course.fuelEstimate = computeFuelEstimate(world.ship, world.course.x, world.course.y);
    if (
      world.course.targetType === 'point' &&
      !world.ship.autopilot &&
      dist(world.ship.x, world.ship.y, world.course.x, world.course.y) < 40
    ) {
      world.course = null;
    }
  }

  updateInteractions(world, controls, dt);
  if (world.mode !== 'playing') return;

  updateHazardsAndPirates(world, dt);
  if (world.mode !== 'playing') return;

  checkRescueTow(world);
}
