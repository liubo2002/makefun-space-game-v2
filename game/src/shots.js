import { CONFIG } from './config.js';
import { dist } from './random.js';
import { computeFuelEstimate } from './world.js';

export function parseQueryParams() {
  const params = new URLSearchParams(window.location.search);
  const rawSeed = Number.parseInt(params.get('seed') ?? '', 10);
  const seed = Number.isFinite(rawSeed) && rawSeed > 0 ? rawSeed : CONFIG.defaultSeed;
  const shot = params.get('shot');
  return { seed, shot };
}

function findClusterSystem(world) {
  const candidates = world.galaxy.systems.filter((s) => s.planets.length >= 3 && !s.isHome);
  candidates.sort((a, b) => b.distanceRatio - a.distanceRatio);
  return candidates[1] ?? candidates[0] ?? world.galaxy.systems[1];
}

export function applyStagedShot(world, shotName) {
  if (!shotName) return null;

  const clusterSys = findClusterSystem(world);
  const stageTime = 14.25;
  world.elapsed = 142;

  // Mark realistic exploration progress across systems.
  world.galaxy.systems.forEach((sys, idx) => {
    if (idx < 6 || sys.id === clusterSys.id) {
      sys.charted = true;
    }
  });
  world.chartedCount = world.galaxy.systems.filter((s) => s.charted).length;
  world.discoveriesCount = 9;

  const hintedRelicSys = world.galaxy.systems.find((s) => s.hasRelic);
  if (hintedRelicSys) hintedRelicSys.relicHinted = true;

  world.log = [
    { time: '02:18', text: `Charted ${clusterSys.name} via deep scan (${world.chartedCount}/12).`, kind: 'chart' },
    { time: '02:04', text: `Anomaly hint: relic signal NE in ${hintedRelicSys?.name ?? 'outer rim'}.`, kind: 'relic' },
    { time: '01:46', text: 'Harvested 3x Prism Shards (82 cr/u).', kind: 'harvest' },
    { time: '01:12', text: 'Encrypted Data Shard recovered (+40 score).', kind: 'discovery' },
    { time: '00:34', text: 'Departed Meridian Dock on frontier survey.', kind: 'info' },
  ];

  if (shotName === 'cover') {
    clusterSys.planets[0].scanned = true;
    const targetPlanet = clusterSys.planets[clusterSys.planets.length - 1];
    targetPlanet.scanned = false;

    const ship = world.ship;
    ship.x = clusterSys.x - 245;
    ship.y = clusterSys.y + 52;
    ship.vx = 185;
    ship.vy = -34;
    ship.angle = Math.atan2(targetPlanet.y - ship.y, targetPlanet.x - ship.x);
    ship.thrustLevel = 1.35;
    ship.boosting = true;
    ship.fuel = 54;
    ship.hull = 91;
    ship.credits = 165;
    ship.dataCount = 4;
    ship.relics = 1;
    ship.cargo = [{ name: 'Prism Shards', units: 3, unitValue: 74, planetId: clusterSys.planets[0].id }];

    world.cameraOffset = { x: 165, y: -8 };
    world.course = {
      targetType: 'planet',
      id: targetPlanet.id,
      name: targetPlanet.name,
      x: targetPlanet.x,
      y: targetPlanet.y,
      fuelEstimate: computeFuelEstimate(ship, targetPlanet.x, targetPlanet.y),
    };
    world.nearbyPrompt = `Autopilot engaged toward ${targetPlanet.name} · Hold E in range to scan`;
    world.banner = {
      title: `Survey Complete: ${clusterSys.planets[0].name}`,
      subtitle: 'Prism Shards Vein · Encrypted Data Shard · Graviton Anomaly',
      kind: 'discovery',
      timer: 3.4,
      maxTimer: CONFIG.exploration.bannerDuration,
    };
    world.mode = 'playing';
    return stageTime;
  }

  if (shotName === 'map') {
    const dest = hintedRelicSys ?? clusterSys;
    world.ship.x = world.galaxy.homeStation.x + 420;
    world.ship.y = world.galaxy.homeStation.y - 260;
    world.ship.fuel = 58;
    world.ship.hull = 88;
    world.ship.credits = 140;
    world.ship.relics = 1;
    world.ship.dataCount = 3;
    world.course = {
      targetType: 'system',
      id: dest.id,
      name: dest.name,
      x: dest.x,
      y: dest.y,
      fuelEstimate: computeFuelEstimate(world.ship, dest.x, dest.y),
    };
    world.mode = 'map';
    return stageTime;
  }

  if (shotName === 'scan') {
    const targetPlanet =
      clusterSys.planets.find((p) => p.hasRings) ??
      clusterSys.planets[1] ??
      clusterSys.planets[0];
    targetPlanet.scanned = false;

    const angle = Math.PI * 0.78;
    const orbitDist = targetPlanet.radius + 108;
    world.ship.x = targetPlanet.x + Math.cos(angle) * orbitDist;
    world.ship.y = targetPlanet.y + Math.sin(angle) * orbitDist;
    world.ship.angle = Math.atan2(targetPlanet.y - world.ship.y, targetPlanet.x - world.ship.x);
    world.ship.thrustLevel = 0.4;
    world.ship.fuel = 49;
    world.ship.hull = 94;
    world.ship.credits = 128;
    world.ship.dataCount = 3;
    world.ship.relics = 1;
    world.ship.cargo = [{ name: 'Cryo Isotopes', units: 2, unitValue: 52, planetId: 'planet-1' }];
    world.cameraOffset = { x: 40, y: 0 };

    world.scanState = {
      planetId: targetPlanet.id,
      planetName: targetPlanet.name,
      mode: 'scan',
      progress: 0.72,
      pingAccumulator: 0.1,
    };
    world.nearbyPrompt = `Scanning ${targetPlanet.name} — keep within ${CONFIG.exploration.scanRange}u`;
    world.mode = 'playing';
    return stageTime;
  }

  if (shotName === 'dock') {
    const station = world.galaxy.homeStation;
    world.ship.x = station.x + 52;
    world.ship.y = station.y - 24;
    world.ship.fuel = 44;
    world.ship.hull = 82;
    world.ship.credits = 215;
    world.ship.dataCount = 5;
    world.ship.relics = 1;
    world.ship.upgrades.longhaulTank = true;
    world.ship.maxFuel = CONFIG.ship.maxFuel + 45;
    world.dockedStation = station;
    world.dockSaleSummary = 'Auto-sold 4 cargo units for +175 cr';
    world.mode = 'dock';
    return stageTime;
  }

  return null;
}
