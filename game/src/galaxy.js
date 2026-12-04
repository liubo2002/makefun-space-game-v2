import { CONFIG } from './config.js';
import { createRng, dist, pick, randInt, randRange } from './random.js';

const ONSET_SYLLABLES = [
  'Al', 'Bel', 'Cor', 'Dra', 'El', 'Fen', 'Gal', 'Hel', 'I', 'Jor',
  'Kal', 'Lyr', 'Mor', 'Nar', 'Or', 'Pel', 'Qua', 'Ryn', 'Sol', 'Tal',
  'Ul', 'Val', 'Wey', 'Xan', 'Yar', 'Zel', 'Kas', 'Ver', 'Thal', 'Cy',
];

const MID_SYLLABLES = [
  'a', 'e', 'i', 'o', 'u', 'ar', 'en', 'or', 'is', 'ul', 'an', 'el', 'ir', 'on',
];

const CODA_SYLLABLES = [
  'aris', 'ion', 'os', 'ara', 'ux', 'eth', 'or', 'ia', 'is', 'an', 'ek', 'urn', 'ae', 'ov',
];

const ROMAN_NUMERALS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'IX'];

const STATION_SUFFIXES = [
  'Relay', 'Anchorage', 'Depot', 'Outpost', 'Beacon', 'Spire', 'Haven', 'Foundry',
];

const STAR_COLORS = [
  { core: '#fff5d6', glow: 'rgba(255, 214, 130, 0.32)', spectral: 'G-Class' },
  { core: '#d9ecff', glow: 'rgba(130, 196, 255, 0.34)', spectral: 'A-Class' },
  { core: '#ffd8ba', glow: 'rgba(255, 148, 92, 0.32)', spectral: 'K-Class' },
  { core: '#ffe6ea', glow: 'rgba(255, 178, 194, 0.30)', spectral: 'F-Class' },
  { core: '#c2e8ff', glow: 'rgba(104, 214, 255, 0.35)', spectral: 'B-Class' },
];

const PLANET_TYPE_KEYS = Object.keys(CONFIG.planetTypes);

function generateSystemName(rng, usedNames) {
  for (let attempt = 0; attempt < 50; attempt++) {
    const useThree = rng() < 0.45;
    const base = useThree
      ? `${pick(rng, ONSET_SYLLABLES)}${pick(rng, MID_SYLLABLES)}${pick(rng, CODA_SYLLABLES)}`
      : `${pick(rng, ONSET_SYLLABLES)}${pick(rng, CODA_SYLLABLES)}`;
    const withNumeral = rng() < 0.28 ? `${base} ${pick(rng, ROMAN_NUMERALS)}` : base;
    if (!usedNames.has(withNumeral)) {
      usedNames.add(withNumeral);
      return withNumeral;
    }
  }
  const fallback = `Sector-${usedNames.size + 1}`;
  usedNames.add(fallback);
  return fallback;
}

function generateSystemPositions(rng) {
  const {
    systemCount,
    minSystemSeparation,
    worldMargin,
  } = CONFIG.galaxy;
  const { worldWidth, worldHeight } = CONFIG;

  const homeX = Math.round(worldWidth * 0.5 + randRange(rng, -90, 90));
  const homeY = Math.round(worldHeight * 0.5 + randRange(rng, -80, 80));
  const positions = [{ x: homeX, y: homeY }];

  let minSep = minSystemSeparation;
  while (positions.length < systemCount) {
    let placed = false;
    for (let attempt = 0; attempt < 260; attempt++) {
      const x = Math.round(randRange(rng, worldMargin, worldWidth - worldMargin));
      const y = Math.round(randRange(rng, worldMargin, worldHeight - worldMargin));
      let clear = true;
      for (const p of positions) {
        if (dist(x, y, p.x, p.y) < minSep) {
          clear = false;
          break;
        }
      }
      if (clear) {
        positions.push({ x, y });
        placed = true;
        break;
      }
    }
    if (!placed) {
      minSep = Math.max(240, minSep - 25);
    }
  }
  return positions;
}

function distributePlanetCounts(rng, systemCount, totalPlanets) {
  const counts = new Array(systemCount).fill(CONFIG.galaxy.minPlanetsPerSystem);
  let remaining = totalPlanets - systemCount * CONFIG.galaxy.minPlanetsPerSystem;
  while (remaining > 0) {
    const idx = randInt(rng, 0, systemCount - 1);
    if (counts[idx] < CONFIG.galaxy.maxPlanetsPerSystem) {
      counts[idx]++;
      remaining--;
    }
  }
  return counts;
}

function choosePlanetType(rng, distanceRatio) {
  if (distanceRatio > 0.65 && rng() < 0.35) {
    return pick(rng, ['crystal', 'lava', 'garden', 'gas giant']);
  }
  if (distanceRatio < 0.25 && rng() < 0.45) {
    return pick(rng, ['rocky', 'ocean', 'desert', 'gas giant']);
  }
  return pick(rng, PLANET_TYPE_KEYS);
}

function createPlanetFindings(rng, planet, distanceRatio) {
  const findings = [];
  const richness = 1 + Math.floor(distanceRatio * 2.2);
  const depositUnits = Math.min(3, Math.max(1, randInt(rng, 1, richness)));

  if (planet.hasRelic) {
    findings.push({
      id: `${planet.id}-relic`,
      kind: 'relic',
      title: 'Ancient Relic Signal',
      detail: `Subspace resonance detected on ${planet.name}. Hold E to recover.`,
      resolved: false,
    });
  }

  findings.push({
    id: `${planet.id}-deposit`,
    kind: 'deposit',
    title: `${planet.cargoName} Vein`,
    detail: `${depositUnits} unit${depositUnits > 1 ? 's' : ''} @ ${planet.cargoValue} cr/u`,
    units: depositUnits,
    resolved: false,
  });

  const extraRoll = rng();
  const targetExtras = distanceRatio > 0.5 ? 2 : extraRoll < 0.65 ? 1 : 0;
  const extraPool = ['shard', 'anomaly', 'life'];
  for (let i = 0; i < targetExtras && findings.length < 3; i++) {
    const kind = pick(rng, extraPool);
    if (kind === 'shard') {
      findings.push({
        id: `${planet.id}-shard-${i}`,
        kind: 'shard',
        title: 'Encrypted Data Shard',
        detail: 'Telemetry archive recovered (+40 score).',
        resolved: false,
      });
    } else if (kind === 'anomaly') {
      findings.push({
        id: `${planet.id}-anomaly-${i}`,
        kind: 'anomaly',
        title: 'Graviton Anomaly',
        detail: 'Triangulates bearing toward an outer relic world.',
        resolved: false,
      });
    } else {
      findings.push({
        id: `${planet.id}-life-${i}`,
        kind: 'life',
        title: 'Biosignature Traces',
        detail: 'Microbial luminescence catalogued in survey log.',
        resolved: false,
      });
    }
  }
  return findings;
}

function generateHazards(rng, homePos, systems) {
  const { worldWidth, worldHeight } = CONFIG;
  const nebulaCount = randInt(rng, CONFIG.galaxy.minNebulae, CONFIG.galaxy.maxNebulae);
  const asteroidCount = randInt(rng, CONFIG.galaxy.minAsteroidFields, CONFIG.galaxy.maxAsteroidFields);

  const nebulae = [];
  const asteroidFields = [];

  const placeCircle = (minR, maxR, existing) => {
    for (let attempt = 0; attempt < 180; attempt++) {
      const radius = Math.round(randRange(rng, minR, maxR));
      const x = Math.round(randRange(rng, 220 + radius, worldWidth - 220 - radius));
      const y = Math.round(randRange(rng, 220 + radius, worldHeight - 220 - radius));
      if (dist(x, y, homePos.x, homePos.y) < radius + 340) continue;
      let nearStation = false;
      for (const sys of systems) {
        if (sys.station && dist(x, y, sys.x, sys.y) < radius + 135) {
          nearStation = true;
          break;
        }
      }
      if (nearStation) continue;
      let overlap = false;
      for (const item of existing) {
        if (dist(x, y, item.x, item.y) < radius + item.radius + 90) {
          overlap = true;
          break;
        }
      }
      if (!overlap) {
        return { x, y, radius };
      }
    }
    return {
      x: Math.round(randRange(rng, 320, worldWidth - 320)),
      y: Math.round(randRange(rng, 320, worldHeight - 320)),
      radius: Math.round((minR + maxR) * 0.5),
    };
  };

  for (let i = 0; i < nebulaCount; i++) {
    const circle = placeCircle(170, 260, [...nebulae, ...asteroidFields]);
    nebulae.push({
      id: `nebula-${i}`,
      name: `Ion Nebula ${i + 1}`,
      ...circle,
      tint: pick(rng, ['#c949ff', '#ff5b8b', '#56d9ff']),
    });
  }

  for (let i = 0; i < asteroidCount; i++) {
    const circle = placeCircle(135, 205, [...nebulae, ...asteroidFields]);
    const rocks = [];
    const rockCount = randInt(rng, 14, 22);
    for (let r = 0; r < rockCount; r++) {
      const angle = randRange(rng, 0, Math.PI * 2);
      const radial = randRange(rng, 18, circle.radius - 14);
      rocks.push({
        dx: Math.round(Math.cos(angle) * radial),
        dy: Math.round(Math.sin(angle) * radial),
        size: Math.round(randRange(rng, 6, 15)),
        rot: Number(randRange(rng, 0, Math.PI * 2).toFixed(3)),
      });
    }
    asteroidFields.push({
      id: `asteroids-${i}`,
      name: `Debris Belt ${i + 1}`,
      ...circle,
      rocks,
    });
  }

  return { nebulae, asteroidFields };
}

/**
 * Deterministically generates the full galaxy from a numeric seed.
 */
export function generateGalaxy(seed = CONFIG.defaultSeed) {
  const rng = createRng(seed);
  const positions = generateSystemPositions(rng);
  const homePos = positions[0];
  const maxHomeDist = Math.max(
    1,
    ...positions.map((p) => dist(p.x, p.y, homePos.x, homePos.y)),
  );

  const usedNames = new Set();
  const planetCounts = distributePlanetCounts(
    rng,
    CONFIG.galaxy.systemCount,
    CONFIG.galaxy.planetCount,
  );

  const systems = positions.map((pos, index) => {
    const isHome = index === 0;
    const name = isHome ? 'Meridian' : generateSystemName(rng, usedNames);
    if (isHome) usedNames.add('Meridian');
    const starColor = isHome ? STAR_COLORS[0] : pick(rng, STAR_COLORS);
    const distanceFromHome = dist(pos.x, pos.y, homePos.x, homePos.y);
    return {
      id: `sys-${index}`,
      index,
      name,
      x: pos.x,
      y: pos.y,
      isHome,
      distanceFromHome,
      distanceRatio: distanceFromHome / maxHomeDist,
      starRadius: isHome ? 28 : Math.round(randRange(rng, 20, 29)),
      starColor,
      chartRadius: CONFIG.galaxy.systemChartRadius,
      charted: isHome,
      relicHinted: false,
      hasRelic: false,
      station: null,
      planets: [],
    };
  });

  // Choose station systems: home + 7 distributed across non-home systems.
  const nonHomeByDist = systems
    .filter((s) => !s.isHome)
    .sort((a, b) => a.distanceFromHome - b.distanceFromHome);
  const stationIndices = new Set([0]);
  const extraStations = CONFIG.galaxy.stationCount - 1;
  for (let i = 0; i < extraStations; i++) {
    const bandStart = Math.floor((i * nonHomeByDist.length) / extraStations);
    const bandEnd = Math.floor(((i + 1) * nonHomeByDist.length) / extraStations) - 1;
    const picked = nonHomeByDist[randInt(rng, bandStart, Math.max(bandStart, bandEnd))];
    if (picked) stationIndices.add(picked.index);
  }

  for (const sys of systems) {
    if (!stationIndices.has(sys.index)) continue;
    const angle = randRange(rng, 0, Math.PI * 2);
    const offset = sys.isHome ? 78 : 74;
    sys.station = {
      id: `stn-${sys.index}`,
      systemId: sys.id,
      name: sys.isHome
        ? CONFIG.mission.homeStationName
        : `${sys.name.split(' ')[0]} ${pick(rng, STATION_SUFFIXES)}`,
      isHome: sys.isHome,
      x: Math.round(sys.x + Math.cos(angle) * offset),
      y: Math.round(sys.y + Math.sin(angle) * offset),
      radius: sys.isHome ? 28 : 22,
    };
  }

  // Mark the 3 systems farthest from home as relic systems.
  const farthestThree = [...systems]
    .filter((s) => !s.isHome)
    .sort((a, b) => b.distanceFromHome - a.distanceFromHome)
    .slice(0, CONFIG.galaxy.relicCount);
  const relicSystemIds = new Set(farthestThree.map((s) => s.id));
  for (const sys of farthestThree) {
    sys.hasRelic = true;
  }

  // Generate 54 planets spread across the 28 systems.
  const planets = [];
  for (const sys of systems) {
    const count = planetCounts[sys.index];
    const baseAngle = randRange(rng, 0, Math.PI * 2);
    const relicPlanetSlot = sys.hasRelic ? randInt(rng, 0, count - 1) : -1;

    for (let p = 0; p < count; p++) {
      const orbitRadius = Math.round(105 + p * 68 + randRange(rng, -10, 14));
      const orbitAngle = Number((baseAngle + p * ((Math.PI * 2) / count) + randRange(rng, -0.35, 0.35)).toFixed(4));
      const type = choosePlanetType(rng, sys.distanceRatio);
      const scheme = CONFIG.planetTypes[type];
      const radius = type === 'gas giant'
        ? Math.round(randRange(rng, 28, 36))
        : Math.round(randRange(rng, 16, 25));
      const cargoValue = Math.round(scheme.baseValue * (1 + sys.distanceRatio * 1.45));
      const hasRelic = sys.hasRelic && p === relicPlanetSlot;

      const planet = {
        id: `planet-${planets.length}`,
        systemId: sys.id,
        systemName: sys.name,
        name: `${sys.name} ${ROMAN_NUMERALS[p] ?? p + 1}`,
        type,
        label: scheme.label,
        radius,
        orbitRadius,
        orbitAngle,
        x: Math.round(sys.x + Math.cos(orbitAngle) * orbitRadius),
        y: Math.round(sys.y + Math.sin(orbitAngle) * orbitRadius),
        colorScheme: scheme,
        hasRings: type === 'ice' || (type === 'gas giant' && rng() < 0.65),
        cargoName: scheme.cargoName,
        cargoValue,
        yieldRichness: 1 + Math.floor(sys.distanceRatio * 2),
        hasRelic,
        relicRecovered: false,
        scanned: false,
        harvested: false,
        findings: [],
      };
      planet.findings = createPlanetFindings(rng, planet, sys.distanceRatio);
      sys.planets.push(planet);
      planets.push(planet);
    }
  }

  const { nebulae, asteroidFields } = generateHazards(rng, homePos, systems);

  return {
    seed,
    width: CONFIG.worldWidth,
    height: CONFIG.worldHeight,
    homeSystemId: systems[0].id,
    homeStation: systems[0].station,
    systems,
    planets,
    nebulae,
    asteroidFields,
    relicSystemIds: [...relicSystemIds],
  };
}
