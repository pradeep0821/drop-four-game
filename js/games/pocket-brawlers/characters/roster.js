/**
 * @fileoverview Playable fighter roster definitions and lookup helpers for Pocket Brawlers.
 */

/**
 * @typedef {Object} FighterColors
 * @property {string} primary
 * @property {string} secondary
 * @property {string} accent
 * @property {string} glow
 */

/**
 * @typedef {Object} MoveListEntry
 * @property {string} input
 * @property {string} name
 * @property {string} description
 */

/**
 * @typedef {Object} FighterConfig
 * @property {string} id
 * @property {string} name
 * @property {string} title
 * @property {string} archetype
 * @property {number} hp
 * @property {number} walkSpeed
 * @property {number} dashSpeed
 * @property {number} jumpVel
 * @property {number} weight
 * @property {number} hurtboxWidth
 * @property {number} hurtboxHeight
 * @property {string} specialName
 * @property {string} ultimateName
 * @property {FighterColors} colors
 * @property {string} bio
 * @property {MoveListEntry[]} moveList
 */

/** @type {FighterConfig[]} */
export const FIGHTERS = [
  {
    id: 'volt',
    name: 'VOLT',
    title: 'Neon Striker',
    archetype: 'Fast Rushdown',
    hp: 940,
    walkSpeed: 6.2,
    dashSpeed: 13.5,
    jumpVel: -18.5,
    weight: 0.95,
    hurtboxWidth: 50,
    hurtboxHeight: 112,
    specialName: 'Chain Lightning',
    ultimateName: 'Volt Overdrive',
    colors: {
      primary: '#00d2ff',
      secondary: '#1e1b4b',
      accent: '#fde047',
      glow: '#38bdf8',
    },
    bio: 'A hyper-kinetic street courier wired with kinetic coils. Overwhelms opponents with blinding startup speed and relentless rushdown.',
    moveList: [
      { input: 'Light', name: 'Spark Jab', description: '4-frame startup jab with rapid recovery.' },
      { input: 'Heavy', name: 'Arc Kick', description: 'Advancing roundhouse kick that chains into specials.' },
      { input: 'Down + Heavy', name: 'Static Sweep', description: 'Low sweeping kick that knocks opponents down.' },
      { input: 'Special', name: 'Chain Lightning', description: 'High-speed electric lunge that closes distance.' },
      { input: 'Ultimate', name: 'Volt Overdrive', description: 'Supercharged blitz dealing massive burst damage.' },
    ],
  },
  {
    id: 'bront',
    name: 'BRONT',
    title: 'Iron Colossus',
    archetype: 'Heavy Grappler',
    hp: 1150,
    walkSpeed: 3.6,
    dashSpeed: 8.8,
    jumpVel: -16.5,
    weight: 1.25,
    hurtboxWidth: 64,
    hurtboxHeight: 124,
    specialName: 'Earthbreaker Slam',
    ultimateName: 'Tectonic Crater',
    colors: {
      primary: '#f97316',
      secondary: '#431407',
      accent: '#fbbf24',
      glow: '#fb923c',
    },
    bio: 'A retired foundry titan clad in molten plating. Slow on approach, but absorbs hits with armor and punishes with devastating throws.',
    moveList: [
      { input: 'Light', name: 'Forge Chop', description: 'Heavy-hitting close chop with solid frame advantage.' },
      { input: 'Heavy', name: 'Anvil Hammer', description: 'Crushing overhead smash with huge knockback.' },
      { input: 'Light + Heavy', name: 'Titan Suplex', description: 'Unblockable command grapple with massive damage.' },
      { input: 'Special', name: 'Earthbreaker Slam', description: 'Armored ground slam that absorbs one hit and knocks down.' },
      { input: 'Ultimate', name: 'Tectonic Crater', description: 'Seismic shockwave that launches and shatters guards.' },
    ],
  },
  {
    id: 'nyx',
    name: 'NYX',
    title: 'Umbral Phantom',
    archetype: 'Trickster & Counter',
    hp: 960,
    walkSpeed: 5.5,
    dashSpeed: 12.5,
    jumpVel: -18.2,
    weight: 0.95,
    hurtboxWidth: 48,
    hurtboxHeight: 110,
    specialName: 'Shadow Shift',
    ultimateName: 'Phantom Eclipse',
    colors: {
      primary: '#a855f7',
      secondary: '#1e1035',
      accent: '#f472b6',
      glow: '#c084fc',
    },
    bio: 'An elusive nocturnal assassin who bends light and tempo. Baits reckless swings into Shadow Shift counters.',
    moveList: [
      { input: 'Light', name: 'Dusk Slash', description: 'Crisp twin-blade jab with long horizontal reach.' },
      { input: 'Heavy', name: 'Crescent Fang', description: 'Sweeping shadow arc that chains cleanly.' },
      { input: 'Down + Heavy', name: 'Nightmare Trip', description: 'Low blade sweep causing hard knockdown.' },
      { input: 'Special', name: 'Shadow Shift', description: 'Counter stance: evades strikes and warps behind for a punish.' },
      { input: 'Ultimate', name: 'Phantom Eclipse', description: 'Blinding umbral barrage across the arena.' },
    ],
  },
  {
    id: 'sola',
    name: 'SOLA',
    title: 'Solar Vanguard',
    archetype: 'Balanced Energy',
    hp: 1000,
    walkSpeed: 4.8,
    dashSpeed: 10.8,
    jumpVel: -17.6,
    weight: 1.0,
    hurtboxWidth: 52,
    hurtboxHeight: 114,
    specialName: 'Solar Burst',
    ultimateName: 'Solar Nova',
    colors: {
      primary: '#f43f5e',
      secondary: '#4c0519',
      accent: '#fde68a',
      glow: '#fb7185',
    },
    bio: 'A disciplined sentinel channeling plasma flares. Controls space with Solar Burst projectiles and shuts down jump-ins with anti-airs.',
    moveList: [
      { input: 'Light', name: 'Flare Palm', description: 'Balanced palm strike with reliable range.' },
      { input: 'Heavy', name: 'Sunburst Kick', description: 'Strong mid-range kick for spacing and combos.' },
      { input: 'Down + Heavy', name: 'Rising Corona', description: 'High-reaching anti-air uppercut that punishes jumpers.' },
      { input: 'Special', name: 'Solar Burst', description: 'Fires a fast plasma orb across the stage.' },
      { input: 'Ultimate', name: 'Solar Nova', description: 'Erupts a massive solar flare with devastating knockback.' },
    ],
  },
];

/** @type {Record<string, FighterConfig>} */
export const FIGHTER_MAP = Object.fromEntries(
  FIGHTERS.map((fighter) => [fighter.id, fighter])
);

/**
 * Retrieves a fighter configuration by ID, falling back to the first fighter.
 * @param {string} id
 * @returns {FighterConfig}
 */
export function getFighter(id) {
  return FIGHTER_MAP[id] || FIGHTERS[0];
}
