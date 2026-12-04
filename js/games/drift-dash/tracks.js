/**
 * Drift Dash track definitions and lookup helpers.
 * Zero-dependency ES module compatible with both browser and Node.
 */

/**
 * @typedef {Object} Waypoint
 * @property {number} x
 * @property {number} y
 */

/**
 * @typedef {Object} BoostPad
 * @property {number} x
 * @property {number} y
 * @property {number} angle - Heading angle in radians
 * @property {number} radius
 */

/**
 * @typedef {Object} PowerUpSpawn
 * @property {string} id
 * @property {number} x
 * @property {number} y
 * @property {'nitro'|'speed'|'shield'} type
 */

/**
 * @typedef {Object} TrackObstacle
 * @property {number} x
 * @property {number} y
 * @property {number} radius
 * @property {'cone'|'barrier'|'oil'} kind
 */

/**
 * @typedef {Object} TrackDecoration
 * @property {number} x
 * @property {number} y
 * @property {string} kind
 * @property {number} size
 * @property {string} color
 */

/**
 * @typedef {Object} TrackTheme
 * @property {string} bg
 * @property {string} grass
 * @property {string} road
 * @property {string} roadEdge
 * @property {string} centerLine
 * @property {string} curbA
 * @property {string} curbB
 * @property {string} accent
 * @property {string} glow
 */

/**
 * @typedef {Object} TrackDefinition
 * @property {string} id
 * @property {string} name
 * @property {'Easy'|'Medium'|'Hard'} difficulty
 * @property {number} laps
 * @property {number} roadWidth
 * @property {number} worldWidth
 * @property {number} worldHeight
 * @property {Waypoint[]} waypoints
 * @property {BoostPad[]} boostPads
 * @property {PowerUpSpawn[]} powerUpSpawns
 * @property {TrackObstacle[]} obstacles
 * @property {TrackDecoration[]} decorations
 * @property {TrackTheme} theme
 */

/**
 * Place a point along a segment between two waypoints with optional lateral offset.
 * @param {Waypoint[]} waypoints
 * @param {number} index
 * @param {number} t - Fraction along segment [0, 1]
 * @param {number} lateralOffset - Perpendicular offset in pixels
 * @returns {{ x: number, y: number, angle: number }}
 */
function sampleSegment(waypoints, index, t = 0.5, lateralOffset = 0) {
  const n = waypoints.length;
  const a = waypoints[index % n];
  const b = waypoints[(index + 1) % n];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const angle = Math.atan2(dy, dx);
  const nx = -Math.sin(angle);
  const ny = Math.cos(angle);
  return {
    x: Math.round(a.x + dx * t + nx * lateralOffset),
    y: Math.round(a.y + dy * t + ny * lateralOffset),
    angle: Number(angle.toFixed(4))
  };
}

const SUNSET_WAYPOINTS = [
  { x: 760, y: 1460 },
  { x: 1250, y: 1480 },
  { x: 1750, y: 1440 },
  { x: 2040, y: 1240 },
  { x: 2100, y: 920 },
  { x: 1960, y: 580 },
  { x: 1640, y: 360 },
  { x: 1240, y: 320 },
  { x: 880, y: 460 },
  { x: 760, y: 740 },
  { x: 520, y: 840 },
  { x: 300, y: 660 },
  { x: 260, y: 1040 },
  { x: 420, y: 1360 }
];

const NEON_WAYPOINTS = [
  { x: 640, y: 1480 },
  { x: 1200, y: 1480 },
  { x: 1780, y: 1460 },
  { x: 2080, y: 1260 },
  { x: 2060, y: 920 },
  { x: 1740, y: 840 },
  { x: 1960, y: 520 },
  { x: 1760, y: 280 },
  { x: 1220, y: 300 },
  { x: 960, y: 560 },
  { x: 620, y: 320 },
  { x: 300, y: 460 },
  { x: 280, y: 940 },
  { x: 340, y: 1320 }
];

const JUNGLE_WAYPOINTS = [
  { x: 700, y: 1490 },
  { x: 1180, y: 1460 },
  { x: 1520, y: 1240 },
  { x: 1860, y: 1400 },
  { x: 2100, y: 1140 },
  { x: 1960, y: 780 },
  { x: 1560, y: 840 },
  { x: 1380, y: 540 },
  { x: 1780, y: 360 },
  { x: 1440, y: 240 },
  { x: 980, y: 320 },
  { x: 820, y: 640 },
  { x: 480, y: 420 },
  { x: 260, y: 660 },
  { x: 360, y: 1060 },
  { x: 340, y: 1380 }
];

/**
 * All playable Drift Dash tracks.
 * @type {TrackDefinition[]}
 */
export const TRACKS = [
  {
    id: 'sunset-circuit',
    name: 'Sunset Circuit',
    difficulty: 'Easy',
    laps: 3,
    roadWidth: 185,
    worldWidth: 2400,
    worldHeight: 1800,
    waypoints: SUNSET_WAYPOINTS,
    boostPads: [
      { ...sampleSegment(SUNSET_WAYPOINTS, 1, 0.5, 0), radius: 34 },
      { ...sampleSegment(SUNSET_WAYPOINTS, 6, 0.5, 0), radius: 34 },
      { ...sampleSegment(SUNSET_WAYPOINTS, 12, 0.45, 0), radius: 34 }
    ],
    powerUpSpawns: [
      { id: 'sc-pu-1', ...sampleSegment(SUNSET_WAYPOINTS, 2, 0.4, -26), type: 'nitro' },
      { id: 'sc-pu-2', ...sampleSegment(SUNSET_WAYPOINTS, 5, 0.5, 24), type: 'speed' },
      { id: 'sc-pu-3', ...sampleSegment(SUNSET_WAYPOINTS, 8, 0.5, 0), type: 'shield' },
      { id: 'sc-pu-4', ...sampleSegment(SUNSET_WAYPOINTS, 10, 0.5, -22), type: 'nitro' },
      { id: 'sc-pu-5', ...sampleSegment(SUNSET_WAYPOINTS, 13, 0.45, 22), type: 'speed' }
    ],
    obstacles: [
      { ...sampleSegment(SUNSET_WAYPOINTS, 1, 0.82, 48), radius: 18, kind: 'cone' },
      { ...sampleSegment(SUNSET_WAYPOINTS, 4, 0.5, -46), radius: 18, kind: 'oil' },
      { ...sampleSegment(SUNSET_WAYPOINTS, 7, 0.55, 48), radius: 18, kind: 'barrier' },
      { ...sampleSegment(SUNSET_WAYPOINTS, 11, 0.55, -44), radius: 18, kind: 'cone' }
    ],
    decorations: [
      { x: 140, y: 200, kind: 'palm', size: 42, color: '#2d6a4f' },
      { x: 460, y: 170, kind: 'palm', size: 38, color: '#40916c' },
      { x: 960, y: 150, kind: 'umbrella', size: 30, color: '#f97316' },
      { x: 1420, y: 140, kind: 'palm', size: 44, color: '#2d6a4f' },
      { x: 1920, y: 180, kind: 'palm', size: 40, color: '#40916c' },
      { x: 2240, y: 260, kind: 'palm', size: 46, color: '#1b4332' },
      { x: 2260, y: 540, kind: 'rock', size: 32, color: '#9c6644' },
      { x: 2280, y: 880, kind: 'palm', size: 42, color: '#2d6a4f' },
      { x: 2250, y: 1220, kind: 'umbrella', size: 28, color: '#fb7185' },
      { x: 2220, y: 1560, kind: 'palm', size: 44, color: '#40916c' },
      { x: 1920, y: 1650, kind: 'palm', size: 38, color: '#2d6a4f' },
      { x: 1500, y: 1670, kind: 'umbrella', size: 30, color: '#facc15' },
      { x: 1020, y: 1680, kind: 'palm', size: 42, color: '#1b4332' },
      { x: 560, y: 1650, kind: 'palm', size: 40, color: '#2d6a4f' },
      { x: 160, y: 1580, kind: 'rock', size: 34, color: '#b08968' },
      { x: 90, y: 1240, kind: 'palm', size: 42, color: '#40916c' },
      { x: 90, y: 880, kind: 'palm', size: 38, color: '#2d6a4f' },
      { x: 110, y: 500, kind: 'umbrella', size: 28, color: '#38bdf8' },
      { x: 520, y: 460, kind: 'palm', size: 38, color: '#2d6a4f' },
      { x: 1140, y: 660, kind: 'palm', size: 44, color: '#40916c' },
      { x: 1420, y: 740, kind: 'umbrella', size: 32, color: '#f97316' },
      { x: 1680, y: 920, kind: 'palm', size: 46, color: '#1b4332' },
      { x: 1460, y: 1120, kind: 'palm', size: 40, color: '#2d6a4f' },
      { x: 1120, y: 1100, kind: 'rock', size: 34, color: '#9c6644' },
      { x: 760, y: 1120, kind: 'palm', size: 42, color: '#40916c' },
      { x: 1280, y: 900, kind: 'umbrella', size: 30, color: '#fb7185' }
    ],
    theme: {
      bg: '#4a2545',
      grass: '#7c3f58',
      road: '#342e3c',
      roadEdge: '#f4a261',
      centerLine: '#ffd166',
      curbA: '#ff6b6b',
      curbB: '#fff3e0',
      accent: '#ff9f1c',
      glow: 'rgba(255, 159, 28, 0.45)'
    }
  },
  {
    id: 'neon-speedway',
    name: 'Neon Speedway',
    difficulty: 'Medium',
    laps: 3,
    roadWidth: 170,
    worldWidth: 2400,
    worldHeight: 1800,
    waypoints: NEON_WAYPOINTS,
    boostPads: [
      { ...sampleSegment(NEON_WAYPOINTS, 1, 0.45, 0), radius: 34 },
      { ...sampleSegment(NEON_WAYPOINTS, 8, 0.45, 0), radius: 34 },
      { ...sampleSegment(NEON_WAYPOINTS, 12, 0.5, 0), radius: 34 }
    ],
    powerUpSpawns: [
      { id: 'ns-pu-1', ...sampleSegment(NEON_WAYPOINTS, 0, 0.65, 22), type: 'nitro' },
      { id: 'ns-pu-2', ...sampleSegment(NEON_WAYPOINTS, 3, 0.5, -20), type: 'shield' },
      { id: 'ns-pu-3', ...sampleSegment(NEON_WAYPOINTS, 6, 0.5, 20), type: 'speed' },
      { id: 'ns-pu-4', ...sampleSegment(NEON_WAYPOINTS, 10, 0.5, 0), type: 'nitro' },
      { id: 'ns-pu-5', ...sampleSegment(NEON_WAYPOINTS, 13, 0.5, -24), type: 'speed' }
    ],
    obstacles: [
      { ...sampleSegment(NEON_WAYPOINTS, 2, 0.4, -42), radius: 18, kind: 'barrier' },
      { ...sampleSegment(NEON_WAYPOINTS, 4, 0.55, 42), radius: 18, kind: 'oil' },
      { ...sampleSegment(NEON_WAYPOINTS, 7, 0.5, -40), radius: 18, kind: 'cone' },
      { ...sampleSegment(NEON_WAYPOINTS, 11, 0.55, 42), radius: 18, kind: 'barrier' },
      { ...sampleSegment(NEON_WAYPOINTS, 12, 0.8, -42), radius: 18, kind: 'oil' }
    ],
    decorations: [
      { x: 140, y: 180, kind: 'pylon', size: 32, color: '#00f5d4' },
      { x: 460, y: 140, kind: 'holoCube', size: 34, color: '#ff2a85' },
      { x: 960, y: 160, kind: 'pylon', size: 30, color: '#00f5d4' },
      { x: 1480, y: 130, kind: 'neonSign', size: 38, color: '#7b2cbf' },
      { x: 2020, y: 160, kind: 'pylon', size: 34, color: '#ff2a85' },
      { x: 2260, y: 360, kind: 'holoCube', size: 36, color: '#00f5d4' },
      { x: 2240, y: 740, kind: 'pylon', size: 32, color: '#ff2a85' },
      { x: 2260, y: 1100, kind: 'neonSign', size: 36, color: '#00f5d4' },
      { x: 2240, y: 1520, kind: 'pylon', size: 34, color: '#ff2a85' },
      { x: 1920, y: 1660, kind: 'holoCube', size: 34, color: '#00f5d4' },
      { x: 1440, y: 1670, kind: 'pylon', size: 30, color: '#ff2a85' },
      { x: 940, y: 1660, kind: 'neonSign', size: 36, color: '#00f5d4' },
      { x: 460, y: 1660, kind: 'pylon', size: 32, color: '#ff2a85' },
      { x: 140, y: 1560, kind: 'holoCube', size: 34, color: '#00f5d4' },
      { x: 100, y: 1120, kind: 'pylon', size: 32, color: '#ff2a85' },
      { x: 100, y: 700, kind: 'neonSign', size: 36, color: '#00f5d4' },
      { x: 120, y: 340, kind: 'pylon', size: 30, color: '#ff2a85' },
      { x: 640, y: 620, kind: 'holoCube', size: 32, color: '#00f5d4' },
      { x: 960, y: 840, kind: 'pylon', size: 34, color: '#ff2a85' },
      { x: 1360, y: 660, kind: 'neonSign', size: 38, color: '#00f5d4' },
      { x: 1540, y: 1060, kind: 'holoCube', size: 34, color: '#ff2a85' },
      { x: 1120, y: 1160, kind: 'pylon', size: 32, color: '#00f5d4' },
      { x: 700, y: 1140, kind: 'neonSign', size: 36, color: '#ff2a85' },
      { x: 600, y: 880, kind: 'pylon', size: 30, color: '#00f5d4' },
      { x: 1300, y: 920, kind: 'holoCube', size: 32, color: '#7b2cbf' },
      { x: 1740, y: 1140, kind: 'pylon', size: 30, color: '#00f5d4' }
    ],
    theme: {
      bg: '#090b1a',
      grass: '#121633',
      road: '#1a1f36',
      roadEdge: '#00f5d4',
      centerLine: '#00f5d4',
      curbA: '#ff2a85',
      curbB: '#00f5d4',
      accent: '#00f5d4',
      glow: 'rgba(0, 245, 212, 0.5)'
    }
  },
  {
    id: 'jungle-run',
    name: 'Jungle Run',
    difficulty: 'Hard',
    laps: 3,
    roadWidth: 160,
    worldWidth: 2400,
    worldHeight: 1800,
    waypoints: JUNGLE_WAYPOINTS,
    boostPads: [
      { ...sampleSegment(JUNGLE_WAYPOINTS, 0, 0.55, 0), radius: 34 },
      { ...sampleSegment(JUNGLE_WAYPOINTS, 5, 0.5, 0), radius: 34 },
      { ...sampleSegment(JUNGLE_WAYPOINTS, 10, 0.45, 0), radius: 34 }
    ],
    powerUpSpawns: [
      { id: 'jr-pu-1', ...sampleSegment(JUNGLE_WAYPOINTS, 2, 0.5, -20), type: 'nitro' },
      { id: 'jr-pu-2', ...sampleSegment(JUNGLE_WAYPOINTS, 4, 0.5, 18), type: 'shield' },
      { id: 'jr-pu-3', ...sampleSegment(JUNGLE_WAYPOINTS, 7, 0.5, -18), type: 'speed' },
      { id: 'jr-pu-4', ...sampleSegment(JUNGLE_WAYPOINTS, 11, 0.5, 20), type: 'nitro' },
      { id: 'jr-pu-5', ...sampleSegment(JUNGLE_WAYPOINTS, 14, 0.5, 0), type: 'shield' }
    ],
    obstacles: [
      { ...sampleSegment(JUNGLE_WAYPOINTS, 1, 0.55, 38), radius: 18, kind: 'cone' },
      { ...sampleSegment(JUNGLE_WAYPOINTS, 3, 0.5, -36), radius: 18, kind: 'oil' },
      { ...sampleSegment(JUNGLE_WAYPOINTS, 6, 0.5, 38), radius: 18, kind: 'barrier' },
      { ...sampleSegment(JUNGLE_WAYPOINTS, 9, 0.55, -36), radius: 18, kind: 'oil' },
      { ...sampleSegment(JUNGLE_WAYPOINTS, 13, 0.5, 38), radius: 18, kind: 'barrier' }
    ],
    decorations: [
      { x: 120, y: 180, kind: 'tree', size: 46, color: '#1b4332' },
      { x: 420, y: 160, kind: 'fern', size: 32, color: '#40916c' },
      { x: 760, y: 150, kind: 'pillar', size: 30, color: '#8d99ae' },
      { x: 1180, y: 120, kind: 'tree', size: 48, color: '#2d6a4f' },
      { x: 1760, y: 130, kind: 'tree', size: 44, color: '#1b4332' },
      { x: 2140, y: 200, kind: 'pillar', size: 32, color: '#8d99ae' },
      { x: 2240, y: 520, kind: 'tree', size: 48, color: '#2d6a4f' },
      { x: 2260, y: 880, kind: 'fern', size: 34, color: '#52b788' },
      { x: 2260, y: 1340, kind: 'tree', size: 46, color: '#1b4332' },
      { x: 2120, y: 1620, kind: 'pillar', size: 32, color: '#8d99ae' },
      { x: 1720, y: 1660, kind: 'tree', size: 44, color: '#2d6a4f' },
      { x: 1320, y: 1660, kind: 'fern', size: 34, color: '#40916c' },
      { x: 860, y: 1670, kind: 'tree', size: 46, color: '#1b4332' },
      { x: 420, y: 1640, kind: 'pillar', size: 30, color: '#8d99ae' },
      { x: 140, y: 1560, kind: 'tree', size: 46, color: '#2d6a4f' },
      { x: 110, y: 1180, kind: 'fern', size: 32, color: '#52b788' },
      { x: 100, y: 820, kind: 'tree', size: 44, color: '#1b4332' },
      { x: 120, y: 420, kind: 'pillar', size: 30, color: '#8d99ae' },
      { x: 560, y: 760, kind: 'tree', size: 40, color: '#2d6a4f' },
      { x: 640, y: 1080, kind: 'pillar', size: 30, color: '#8d99ae' },
      { x: 980, y: 980, kind: 'tree', size: 46, color: '#1b4332' },
      { x: 1200, y: 840, kind: 'fern', size: 34, color: '#40916c' },
      { x: 1240, y: 1140, kind: 'pillar', size: 32, color: '#8d99ae' },
      { x: 1760, y: 1080, kind: 'fern', size: 32, color: '#52b788' },
      { x: 1760, y: 600, kind: 'tree', size: 40, color: '#2d6a4f' },
      { x: 1160, y: 540, kind: 'pillar', size: 28, color: '#8d99ae' }
    ],
    theme: {
      bg: '#0c261c',
      grass: '#143d2b',
      road: '#5c4d3c',
      roadEdge: '#a3b18a',
      centerLine: '#dad7cd',
      curbA: '#d4a373',
      curbB: '#588157',
      accent: '#80ed99',
      glow: 'rgba(128, 237, 153, 0.45)'
    }
  }
];

/**
 * Lookup map of tracks keyed by track ID.
 * @type {Record<string, TrackDefinition>}
 */
export const TRACK_MAP = Object.freeze(
  Object.fromEntries(TRACKS.map((track) => [track.id, track]))
);

/**
 * Retrieve a track definition by ID, falling back to the first track.
 * @param {string} id
 * @returns {TrackDefinition}
 */
export function getTrackById(id) {
  return TRACK_MAP[id] || TRACKS[0];
}
