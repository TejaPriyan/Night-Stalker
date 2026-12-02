import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';

import {
  ACHIEVEMENTS_LIST,
  AIRCRAFT_LIST,
  CONTROL_PRESETS,
  DEFAULT_SETTINGS,
  DIFFICULTIES,
  GAME_MODES,
  LIVERIES,
  WEAPONS_SPEC,
} from '../src/config/gameConfig.js';
import { FAQ_ITEMS } from '../src/config/faqData.js';
import { AudioEngine } from '../src/engine/AudioEngine.js';
import { createMaterialLibrary } from '../src/engine/Materials.js';
import { ObjectPool } from '../src/engine/ObjectPool.js';
import { createAircraft } from '../src/engine/HelicopterBuilder.js';
import {
  buildWorld,
  CARRIER_POS,
  getSurfaceHeightAt,
  getTerrainHeight,
  SKY_CEILING,
  WORLD_BOUND,
} from '../src/engine/WorldBuilder.js';
import {
  createBoss,
  createConvoy,
  createEnemyHeli,
  createInterceptorJet,
  createSAM,
  createSwarmDrone,
  createTank,
  disposeEnemy,
  updateEnemyHealthBar,
} from '../src/engine/EnemyFactory.js';
import { WeatherSystem } from '../src/engine/WeatherSystem.js';
import { computeAutoPilotActions } from '../src/engine/AutoPilotAI.js';
import { loadPilotRecord, loadSettings, recordSortieResult, saveSettings } from '../src/utils/storage.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function installMockCanvasDocument() {
  const prevDoc = globalThis.document;
  const noop = () => {};
  globalThis.document = {
    createElement: () => ({
      width: 512,
      height: 512,
      getContext: () => ({
        fillStyle: '',
        strokeStyle: '',
        lineWidth: 1,
        font: '',
        fillRect: noop,
        strokeRect: noop,
        clearRect: noop,
        beginPath: noop,
        moveTo: noop,
        lineTo: noop,
        closePath: noop,
        arc: noop,
        stroke: noop,
        fill: noop,
        fillText: noop,
      }),
    }),
  };
  return () => {
    if (prevDoc === undefined) delete globalThis.document;
    else globalThis.document = prevDoc;
  };
}

test('Game config defines 4 valid modified aircraft, 5 modes, 6 liveries, and 4 difficulties', () => {
  assert.equal(AIRCRAFT_LIST.length, 4);
  assert.equal(GAME_MODES.length, 5);
  assert.equal(LIVERIES.length, 6);
  assert.equal(DIFFICULTIES.length, 4);
  assert.equal(CONTROL_PRESETS.length, 2);
  assert.ok(WEAPONS_SPEC.length >= 4);
  assert.ok(ACHIEVEMENTS_LIST.length >= 7);

  assert.ok(AIRCRAFT_LIST.some((a) => a.id === DEFAULT_SETTINGS.aircraft));
  assert.ok(GAME_MODES.some((m) => m.id === DEFAULT_SETTINGS.mode));
  assert.ok(LIVERIES.some((l) => l.id === DEFAULT_SETTINGS.skin));
  assert.ok(DIFFICULTIES.some((d) => d.id === DEFAULT_SETTINGS.difficulty));
  assert.ok(CONTROL_PRESETS.some((c) => c.id === DEFAULT_SETTINGS.controlPreset));

  for (const craft of AIRCRAFT_LIST) {
    assert.ok(craft.flight.accel > 0);
    assert.ok(craft.flight.boostMult > 1);
    assert.ok(craft.flight.maxNitro >= 100);
    assert.ok(craft.flight.gunDamage > 0);
    assert.ok(craft.flight.gunSpeed >= 200);
  }

  // Ensure fair survivability across every difficulty tier (no 2-shot instakill regressions)
  for (const diff of DIFFICULTIES) {
    assert.ok(diff.playerMaxHP >= 160, `${diff.id} should have fair Hull HP`);
    assert.ok(diff.playerMaxShield >= 80, `${diff.id} should have rechargeable Shield`);
  }
});

test('All 4 modified 3D aircraft models and 6 liveries build and dispose cleanly', () => {
  const restoreDoc = installMockCanvasDocument();
  try {
    const scene = new THREE.Scene();
    const mats = createMaterialLibrary('crimson');

    for (const livery of LIVERIES) {
      mats.applyLivery(livery.id);
    }

    for (const spec of AIRCRAFT_LIST) {
      const craft = createAircraft(scene, mats, spec.id, { enableSpotLight: true });
      assert.equal(craft.aircraftId, spec.id);
      assert.ok(craft.root instanceof THREE.Group);
      assert.ok(craft.afterburnerCones.length === 2);
      assert.ok(craft.wingtips.length === 2);
      assert.ok(Array.isArray(craft.ownMaterials));
      assert.ok(craft.landingGear.length === 3);

      craft.ownMaterials.forEach((m) => m.dispose());
      craft.root.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
      });
      if (craft.spotTarget) scene.remove(craft.spotTarget);
      scene.remove(craft.root);
    }

    mats.dispose();
  } finally {
    restoreDoc();
  }
});

test('All 6 enemy types (Phantom Jet, Swarm Drone, Tank, SAM, Viper Heli, Convoy, Leviathan Boss) build, update HP bars, and dispose cleanly', () => {
  const restoreDoc = installMockCanvasDocument();
  try {
    const scene = new THREE.Scene();
    const mats = createMaterialLibrary('stealth');

    const spawned = [
      createInterceptorJet(scene, mats, 120, 80, 120, { isPursuitTarget: true, speedMult: 1.1 }),
      createSwarmDrone(scene, mats, 60, 50, -40, 1.0),
      createTank(scene, mats, -90, 80),
      createSAM(scene, mats, -120, -60),
      createEnemyHeli(scene, mats, 80, -100, 'player', 1.0),
      createConvoy(scene, mats, -70, 130),
      createBoss(scene, mats, 0, 210, 2),
    ];

    assert.equal(spawned.length, 7);
    for (const enemy of spawned) {
      assert.ok(enemy.hp > 0);
      assert.ok(enemy.hitRadius > 0);
      enemy.hp = Math.floor(enemy.hp * 0.45);
      updateEnemyHealthBar(enemy);
      disposeEnemy(enemy, scene);
    }

    assert.equal(scene.children.length, 0);
    mats.dispose();
  } finally {
    restoreDoc();
  }
});

test('ObjectPool recycles particles, smoke, flashes, and rings without leaking', () => {
  const scene = new THREE.Scene();
  const pool = new ObjectPool(scene);

  pool.spawnExplosion(new THREE.Vector3(10, 20, 30), 2.0, 0xff6622);
  pool.spawnSmoke(new THREE.Vector3(0, 10, 0));
  assert.ok(pool.activeParticles.length > 0);
  assert.ok(pool.activeFlashes.length === 1);
  assert.ok(pool.activeRings.length === 1);
  assert.ok(pool.activeSmoke.length === 1);

  // Step forward past all lifetimes so everything recycles cleanly
  for (let i = 0; i < 40; i++) {
    pool.update(0.05);
  }
  assert.equal(pool.activeParticles.length, 0);
  assert.equal(pool.activeFlashes.length, 0);
  assert.equal(pool.activeRings.length, 0);
  assert.equal(pool.activeSmoke.length, 0);
  assert.ok(pool.freeParticles.length > 0);

  pool.dispose();
  assert.equal(scene.children.length, 0);
});

test('WorldBuilder & WeatherSystem build, step, reset, and dispose cleanly', () => {
  const restoreDoc = installMockCanvasDocument();
  try {
    assert.ok(WORLD_BOUND >= 600);
    assert.ok(SKY_CEILING >= 220);
    assert.equal(getSurfaceHeightAt(0, 0), 0.0);
    assert.equal(getSurfaceHeightAt(CARRIER_POS.x, CARRIER_POS.z), 5.65);

    for (let x = -600; x <= 600; x += 150) {
      for (let z = -600; z <= 600; z += 150) {
        assert.ok(Number.isFinite(getTerrainHeight(x, z)));
      }
    }

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x071224, 0.0014);
    const mats = createMaterialLibrary('stealth');
    const world = buildWorld(scene, mats);
    assert.ok(world.buildings.length > 40);
    assert.ok(world.boostRings.length === 8);

    world.buildings[0].alive = false;
    world.resetBuildings();
    assert.equal(world.buildings[0].alive, true);
    world.updateWorld(0.016, 1.0);

    const light = new THREE.DirectionalLight(0xffffff, 0);
    const weather = new WeatherSystem(scene, light);
    assert.equal(weather.getWeatherName(), 'CLEAR');
    assert.equal(weather.cycleWeather(), 'RAIN');
    assert.equal(weather.cycleWeather(), 'STORM');
    weather.update(0.05, new THREE.Vector3(0, 50, 0), false);
    weather.reset();
    assert.equal(weather.getWeatherName(), 'CLEAR');

    weather.dispose();
    world.dispose();
    mats.dispose();
  } finally {
    restoreDoc();
  }
});

test('AudioEngine handles headless / no-AudioContext environments safely', () => {
  const audio = new AudioEngine(0.8);
  audio.setAircraftType(true);
  audio.setVolume(0.5);
  audio.setPaused(false);
  audio.playGun('railgun');
  audio.playSonicBoom();
  audio.playBarrelRoll();
  audio.playEmpBlast();
  audio.playRwrWarning();
  audio.playExplosion(1.5);
  audio.dispose();
  assert.equal(audio.disposed, true);
});

test('Storage persists settings and aggregates pilot sortie records cleanly', () => {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };

  assert.deepEqual(loadSettings(), DEFAULT_SETTINGS);
  saveSettings({ ...DEFAULT_SETTINGS, aircraft: 'phantom', difficulty: 'ace' });
  assert.equal(loadSettings().aircraft, 'phantom');
  assert.equal(loadSettings().difficulty, 'ace');

  const r1 = recordSortieResult({
    mode: 'pursuit',
    difficulty: 'veteran',
    score: 4200,
    kills: 9,
    wave: 2,
    bldKills: 1,
    bossesDestroyed: 0,
    victory: false,
    achievements: ['First Blood', 'Mach Hunter'],
  });
  assert.equal(r1.highScore, 4200);
  assert.equal(r1.totalKills, 9);

  const r2 = recordSortieResult({
    mode: 'boss',
    difficulty: 'ace',
    score: 3100,
    kills: 5,
    wave: 1,
    bldKills: 0,
    bossesDestroyed: 1,
    victory: true,
    achievements: ['First Blood', 'Boss Slayer'],
  });
  assert.equal(r2.highScore, 4200);
  assert.equal(r2.totalKills, 14);
  assert.equal(r2.bossesDestroyed, 1);
  assert.equal(r2.unlockedAchievements.length, 3);
  assert.equal(loadPilotRecord().recentSorties.length, 2);

  delete globalThis.localStorage;
});

test('SEO, GEO, and AEO tags, valid JSON-LD schemas, and FAQ parity in index.html', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

  assert.match(html, /<title>.*VX-99 Nightstalker.*<\/title>/);
  assert.match(html, /<meta\s+name="description"/);
  assert.match(html, /<meta\s+property="og:title"/);
  assert.match(html, /<meta\s+property="og:image"/);
  assert.match(html, /<meta\s+name="twitter:card"/);
  assert.match(html, /rel="canonical"/);
  assert.match(html, /rel="icon"/);
  assert.match(html, /rel="manifest"/);
  assert.match(html, /href="(\/|%BASE_URL%)llms\.txt"/);
  assert.match(html, /<noscript>/);

  const ldMatch = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  assert.ok(ldMatch, 'JSON-LD script tag must exist in index.html');
  const parsed = JSON.parse(ldMatch[1]);
  assert.ok(Array.isArray(parsed['@graph']));

  const types = new Set(parsed['@graph'].map((node) => node['@type']));
  assert.ok(types.has('VideoGame'));
  assert.ok(types.has('WebApplication'));
  assert.ok(types.has('FAQPage'));
  assert.ok(types.has('HowTo'));

  const faqNode = parsed['@graph'].find((n) => n['@type'] === 'FAQPage');
  assert.equal(faqNode.mainEntity.length, FAQ_ITEMS.length);
  FAQ_ITEMS.forEach((item, idx) => {
    assert.equal(faqNode.mainEntity[idx].name, item.question);
    assert.equal(faqNode.mainEntity[idx].acceptedAnswer.text, item.answer);
  });
});

test('Public SEO/GEO/AEO discovery files and GitHub repo files exist and are valid', () => {
  const requiredFiles = [
    'LICENSE',
    'README.md',
    '.gitignore',
    'CONTRIBUTING.md',
    'SECURITY.md',
    'CODE_OF_CONDUCT.md',
    'vercel.json',
    '.github/workflows/ci.yml',
    '.github/ISSUE_TEMPLATE/bug_report.md',
    '.github/ISSUE_TEMPLATE/feature_request.md',
    '.github/pull_request_template.md',
    'public/robots.txt',
    'public/sitemap.xml',
    'public/llms.txt',
    'public/llms-full.txt',
    'public/favicon.svg',
    'public/og-image.svg',
    'public/site.webmanifest',
  ];

  for (const rel of requiredFiles) {
    const full = path.join(ROOT, rel);
    assert.ok(fs.existsSync(full), `Missing required file: ${rel}`);
    assert.ok(fs.statSync(full).size > 0, `File should not be empty: ${rel}`);
  }

  JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
  JSON.parse(fs.readFileSync(path.join(ROOT, 'public/site.webmanifest'), 'utf8'));
});

test('Wingman helicopter has been completely removed from solo gameplay', () => {
  const engineCode = fs.readFileSync(path.join(ROOT, 'src/engine/GameEngine.js'), 'utf8');
  const hudCode = fs.readFileSync(path.join(ROOT, 'src/components/game/CombatHUD.jsx'), 'utf8');
  assert.doesNotMatch(engineCode, /wingmanHP|updateWingman/i);
  assert.doesNotMatch(hudCode, /GHOST-2 WINGMAN/i);
});

test('AutoPilotAI chases fleeing pursuit bandits, dodges missiles, triggers EMP on swarms, and collects Supply Orbs', () => {
  const spec = AIRCRAFT_LIST[1]; // F-44 Razorwing
  const baseState = {
    playerHP: 200,
    maxPlayerHP: 200,
    playerShield: 120,
    maxPlayerShield: 120,
    nitro: 100,
    gunHeat: 10,
    gunOverheated: false,
    empCD: 0,
    evadeCD: 0,
    flrCD: 0,
    rktCD: 0,
    mslCD: 0,
    ammoRkt: 40,
    ammoMsl: 8,
    ammoFlr: 12,
  };

  // 1. Chasing a fleeing Ace Bandit directly ahead at 180m -> Nitro boost + fire cannon/missile
  const bandit = {
    type: 'jet',
    name: 'ACE BANDIT SU-57',
    isPursuitTarget: true,
    aimOffsetY: 0.2,
    vel: new THREE.Vector3(0, 0, 50),
    mesh: { position: new THREE.Vector3(0, 66, 180) },
  };
  const chaseAct = computeAutoPilotActions({
    playerPos: new THREE.Vector3(0, 66, 0),
    playerYaw: 0,
    state: baseState,
    aircraftSpec: spec,
    enemies: [bandit],
    projectiles: [],
    supplyCrates: [],
    buildings: [],
    camera: null,
    elapsed: 1.0,
  });
  assert.equal(chaseAct.targetEnemy, bandit);
  assert.equal(chaseAct.wantsBoost, true);
  assert.equal(chaseAct.fireGun, true);
  assert.equal(chaseAct.fireMissile, true);

  // 2. Incoming SAM missile at 55m -> Barrel Roll evade!
  const samAct = computeAutoPilotActions({
    playerPos: new THREE.Vector3(0, 66, 0),
    playerYaw: 0,
    state: baseState,
    aircraftSpec: spec,
    enemies: [bandit],
    projectiles: [{ isFriendly: false, isSAM: true, divertedByFlare: false, mesh: { position: new THREE.Vector3(0, 66, 55) } }],
    supplyCrates: [],
    buildings: [],
    camera: null,
    elapsed: 1.0,
  });
  assert.equal(samAct.triggerBarrelRoll, true);

  // 3. Two Wasp Drones closing within 60m -> EMP Shockwave!
  const empAct = computeAutoPilotActions({
    playerPos: new THREE.Vector3(0, 66, 0),
    playerYaw: 0,
    state: baseState,
    aircraftSpec: spec,
    enemies: [
      { type: 'drone', name: 'WASP', mesh: { position: new THREE.Vector3(30, 66, 20) } },
      { type: 'drone', name: 'WASP', mesh: { position: new THREE.Vector3(-25, 66, 30) } },
    ],
    projectiles: [],
    supplyCrates: [],
    buildings: [],
    camera: null,
    elapsed: 1.0,
  });
  assert.equal(empAct.triggerEmp, true);

  // 4. Low HP with nearby Supply Orb -> steers to collect Supply Orb!
  const healAct = computeAutoPilotActions({
    playerPos: new THREE.Vector3(0, 66, 0),
    playerYaw: 0,
    state: { ...baseState, playerHP: 70, playerShield: 10 },
    aircraftSpec: spec,
    enemies: [bandit],
    projectiles: [],
    supplyCrates: [{ group: { position: new THREE.Vector3(0, 66, 80) } }],
    buildings: [],
    camera: null,
    elapsed: 1.0,
  });
  assert.equal(healAct.statusText, 'RECOVERING SUPPLY ORB');
});

test('Legacy unwanted monolith files have been removed from workspace root', () => {
  assert.equal(fs.existsSync(path.join(ROOT, 'HELI.txt')), false);
  assert.equal(fs.existsSync(path.join(ROOT, 'helicopter_4k.html')), false);
  assert.equal(fs.existsSync(path.join(ROOT, 'helicopter_4k_backup.html')), false);
});
