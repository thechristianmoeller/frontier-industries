/**
 * Economy and world constants for Frontier Industries (web slice).
 *
 * The economy tables below are copied verbatim from the Unreal project's
 * Content/Data/gamedata.json (version 3, 2026-11-26). Regenerate rather than
 * hand-editing if the native data changes -- the numbers are the design.
 *
 * Units: the Unreal build works in centimetres with Z up; this build works in
 * METRES with Y up. LAYOUT below records both so the two can be compared.
 *   web.x = ue.x / 100    web.y = ue.z / 100    web.z = -ue.y / 100
 */

export const GAME_DATA = {
  "resources": [
    {
      "id": "iron_ore",
      "display": "Iron Ore",
      "tint": "#B4785A",
      "volume": 1.0,
      "price": 14.0,
      "category": "raw"
    },
    {
      "id": "silicates",
      "display": "Silicates",
      "tint": "#8FA6B4",
      "volume": 1.0,
      "price": 11.0,
      "category": "raw"
    },
    {
      "id": "ice",
      "display": "Ice",
      "tint": "#9FD8F0",
      "volume": 1.0,
      "price": 8.0,
      "category": "raw"
    },
    {
      "id": "iron_ingot",
      "display": "Iron Ingot",
      "tint": "#D9DEE4",
      "volume": 0.8,
      "price": 46.0,
      "category": "refined"
    },
    {
      "id": "glass",
      "display": "Glass",
      "tint": "#7FE3D6",
      "volume": 0.8,
      "price": 38.0,
      "category": "refined"
    },
    {
      "id": "water",
      "display": "Water",
      "tint": "#4C9BE8",
      "volume": 1.0,
      "price": 14.0,
      "category": "refined"
    },
    {
      "id": "alloy_plate",
      "display": "Alloy Plate",
      "tint": "#C7A46A",
      "volume": 1.2,
      "price": 120.0,
      "category": "component"
    }
  ],
  "recipes": [
    {
      "id": "refine_iron",
      "display": "Smelt Iron Ingots",
      "output": "iron_ingot",
      "output_amount": 3,
      "seconds": 18.0,
      "inputs": [
        {
          "id": "iron_ore",
          "amount": 6
        }
      ]
    },
    {
      "id": "refine_glass",
      "display": "Fuse Silicate Glass",
      "output": "glass",
      "output_amount": 3,
      "seconds": 16.0,
      "inputs": [
        {
          "id": "silicates",
          "amount": 6
        }
      ]
    },
    {
      "id": "melt_ice",
      "display": "Melt Ice to Water",
      "output": "water",
      "output_amount": 6,
      "seconds": 12.0,
      "inputs": [
        {
          "id": "ice",
          "amount": 6
        }
      ]
    },
    {
      "id": "forge_plate",
      "display": "Forge Alloy Plate",
      "output": "alloy_plate",
      "output_amount": 1,
      "seconds": 26.0,
      "inputs": [
        {
          "id": "iron_ingot",
          "amount": 2
        },
        {
          "id": "glass",
          "amount": 1
        }
      ]
    }
  ],
  "modules": [
    {
      "id": "solar_array",
      "display": "Solar Array",
      "cost": 1600,
      "description": "Adds station power. +8% market demand.",
      "mesh": "SM_Station_SolarArray",
      "extent": [
        420,
        180,
        420
      ],
      "price_bonus": 0.08
    },
    {
      "id": "storage_module",
      "display": "Storage Module",
      "cost": 2200,
      "description": "Pressurised commodity store. +8% market demand.",
      "mesh": "SM_Station_Storage",
      "extent": [
        300,
        300,
        300
      ],
      "price_bonus": 0.08
    },
    {
      "id": "refinery_module",
      "display": "Refinery Module",
      "cost": 3800,
      "description": "Ore processing line. +15% refine speed, +8% market demand.",
      "mesh": "SM_Station_Refinery",
      "extent": [
        320,
        320,
        320
      ],
      "price_bonus": 0.08
    },
    {
      "id": "hab_module",
      "display": "Habitation Ring",
      "cost": 2800,
      "description": "Crew quarters and trade offices. +12% market demand.",
      "mesh": "SM_Station_Core",
      "extent": [
        340,
        340,
        260
      ],
      "price_bonus": 0.12
    }
  ],
  "settings": {
    "starting_credits": 800,
    "cargo_capacity_m3": 60.0,
    "mining_rate_units_per_second": 1.6,
    "mining_range_cm": 12000.0
  }
};

export const RESOURCES = GAME_DATA.resources;
export const RECIPES = GAME_DATA.recipes;
export const MODULES = GAME_DATA.modules;
export const SETTINGS = GAME_DATA.settings;

export const RESOURCE_BY_ID = Object.fromEntries(RESOURCES.map((r) => [r.id, r]));
export const MODULE_BY_ID = Object.fromEntries(MODULES.map((m) => [m.id, m]));
export const RECIPE_BY_ID = Object.fromEntries(RECIPES.map((r) => [r.id, r]));

/** Fixed world layout, from Core/FSWorldLayout.h. */
export const LAYOUT = {
  station: [0, 0, 0],
  beltCenter: [60, -9, -80],        // UE (6000, 8000, -900)
  beltRadius: 80,                    // UE 8000
  beltZJitter: 18,                   // UE +-1800
  starterCenter: [24, -4, -36],      // UE (2400, 3600, -400)
  starterRadius: 14,                 // UE 1400
  starterCount: 6,
  asteroidCount: 54,
  shipSpawn: [0, 0, 52],             // UE (0, -5200, 0), yaw 90 = facing -Z here
  dockPoint: [0, 0, 32],             // UE (0, -3200, 0)
  dockRadius: 26,                    // UE 2600
  interior: [-12, 0, 0],             // UE (-1200, 0, 0)
  pilotSpawn: [-12, 0, 3],            // UE (-1200, -300, 120)
  buildPlaneX: 42,                   // UE 4200
  berths: [                          // UE x=4200, y=-1600/0/1600, z=900
    { id: 'SITE_A', y: 9, z: 16 },
    { id: 'SITE_B', y: 9, z: 0 },
    { id: 'SITE_C', y: 9, z: -16 },
  ],
  berthHalf: 7.2,                    // UE 720 (1440 x 1440 berth face)
  gridSnap: 2,                       // UE 200
};

/** Flight, mining and market tuning, from FSSpacecraftPawn.h / FSSimSubsystem.cpp. */
export const TUNING = {
  maxSpeed: 120,                     // UE 12000 cm/s
  boostMultiplier: 2.2,
  assistDamping: 2.6,
  pitchSpeed: 1.35,                  // rad/s at full arrow input (~77 deg/s)
  yawSpeed: 1.35,
  rollSpeed: 1.9,
  mouseSensitivity: 0.0022,          // rad per pixel
  maxEnergy: 100,
  energyRecharge: 5,
  miningDrain: 9,
  boostDrain: 9,
  miningRate: SETTINGS.mining_rate_units_per_second,
  miningRange: SETTINGS.mining_range_cm / 100,
  beamRadius: 2.2,                   // UE 220 cm sphere sweep
  cargoCapacity: SETTINGS.cargo_capacity_m3,
  priceRecovery: 0.012,
  sellPressure: 0.0035,
  indexMin: 0.55,
  indexMax: 1.6,
  refineBonusPerModule: 0.5,         // GetRefineSpeedMultiplier(): 1 + 0.5 each
  hullHalf: [7, 2.1, 4],             // UE box extent 700 x 400 x 210
  camera: {
    chaseDistance: 24,
    chaseHeight: 6.4,
    chaseFov: 82,
    cockpitFov: 95,
    cockpitOffset: [0, 1.05, -3.6],
  },
};

/** Palette: ART_BIBLE / ART_DIRECTION. */
export const PALETTE = {
  hull: '#0E1319',
  aluminium: '#5C6470',
  aluminiumLight: '#8B939E',
  orange: '#9E2E05',
  orangeBright: '#FF7314',
  cyan: '#1AC8FF',
  cyanDim: '#0B6E8C',
  glass: '#0A2A38',
  rock: '#5A5F66',
  rockDark: '#2B2F35',
  paper: '#D7E6EE',
};

/** Asteroid compositions, copied from AFSGameMode::SpawnAsteroid. */
export const ASTEROID_TYPES = {
  ferrous: { label: 'Ferrous', composition: [['iron_ore', 70], ['silicates', 20], ['ice', 10]] },
  silicate: { label: 'Silicate', composition: [['silicates', 70], ['iron_ore', 12], ['ice', 18]] },
  icy: { label: 'Icy', composition: [['ice', 65], ['silicates', 25], ['iron_ore', 10]] },
};

/** HUD progression ladder (design intention; modules raised at Port Haven gate it). */
export const TIERS = [
  { name: 'INDEPENDENT MINER', hint: 'Leased craft, no berths' },
  { name: 'INDUSTRIAL CONTRACTOR', hint: 'First module on a Port Haven berth' },
  { name: 'STATION OWNER', hint: 'Two berths online' },
  { name: 'MANUFACTURER', hint: 'Three berths and a working supply line' },
];
