import * as THREE from 'three';
import { getTerrainHeight } from './WorldBuilder.js';

function createHealthBarSprite(scaleX = 4.6, scaleY = 0.58) {
  const canvas = document.createElement('canvas');
  canvas.width = 96;
  canvas.height = 12;
  const ctx = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(scaleX, scaleY, 1);
  sprite.renderOrder = 20;
  return { sprite, tex, mat, ctx, lastPct: -1 };
}

export function updateEnemyHealthBar(enemy) {
  const hb = enemy.hb;
  const pct = Math.max(0, Math.min(1, enemy.hp / enemy.mhp));
  if (Math.abs(pct - hb.lastPct) < 0.004) return;
  hb.lastPct = pct;

  const ctx = hb.ctx;
  ctx.clearRect(0, 0, 96, 12);
  ctx.fillStyle = 'rgba(4, 10, 18, 0.82)';
  ctx.fillRect(0, 0, 96, 12);
  ctx.strokeStyle = enemy.isPursuitTarget ? '#ff8822' : 'rgba(0, 240, 255, 0.5)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(0.5, 0.5, 95, 11);
  ctx.fillStyle = enemy.isPursuitTarget
    ? '#ff7722'
    : pct > 0.55
      ? '#00ff88'
      : pct > 0.25
        ? '#ffcc00'
        : '#ff3b4e';
  ctx.fillRect(2, 2, Math.max(0, 92 * pct), 8);
  hb.tex.needsUpdate = true;
}

export function disposeEnemy(enemy, scene) {
  scene.remove(enemy.mesh);
  enemy.hb.tex.dispose();
  enemy.hb.mat.dispose();
  enemy.mesh.traverse((child) => {
    if (child.isMesh && child.geometry) {
      child.geometry.dispose();
    }
  });
}

// ==================== NEW: SUPERSONIC SU-57 PHANTOM INTERCEPTOR JET ====================
export function createInterceptorJet(scene, mats, x, y, z, { isPursuitTarget = false, speedMult = 1.0 } = {}) {
  const g = new THREE.Group();

  const fuselage = new THREE.Mesh(new THREE.ConeGeometry(0.95, 8.8, 6), mats.shared.enemyJetMat);
  fuselage.rotation.x = Math.PI / 2;
  fuselage.scale.set(1.25, 1, 0.55);
  fuselage.castShadow = true;
  g.add(fuselage);

  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.65, 10, 8), mats.canopyGlassMat);
  canopy.scale.set(0.8, 0.55, 2.2);
  canopy.position.set(0, 0.45, 1.4);
  g.add(canopy);

  // Swept delta stealth wings
  for (let s = -1; s <= 1; s += 2) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.14, 2.8), mats.shared.enemyJetMat);
    wing.position.set(s * 2.5, 0, -1.2);
    wing.rotation.y = s * 0.45;
    g.add(wing);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.06, 0.22), mats.shared.enemyJetAccentMat);
    stripe.position.set(s * 2.4, 0.09, -1.0);
    stripe.rotation.y = s * 0.45;
    g.add(stripe);

    const vFin = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.65, 1.4), mats.shared.enemyJetMat);
    vFin.position.set(s * 1.45, 0.85, -3.5);
    vFin.rotation.z = s * -0.4;
    g.add(vFin);

    // Twin blazing red-orange jet afterburners
    const burner = new THREE.Mesh(new THREE.ConeGeometry(0.36, 3.6, 8, 1, true), mats.shared.enemyJetBurnerMat);
    burner.rotation.x = -Math.PI / 2;
    burner.position.set(s * 0.62, 0, -5.8);
    g.add(burner);
  }

  // Glowing Pursuit Ring around high-value fleeing targets!
  if (isPursuitTarget) {
    const beacon = new THREE.Mesh(
      new THREE.TorusGeometry(4.4, 0.14, 6, 20),
      mats.shared.pursuitBeaconMat
    );
    beacon.rotation.x = Math.PI / 2;
    g.add(beacon);
  }

  const hb = createHealthBarSprite(5.6, 0.65);
  hb.sprite.position.y = 3.6;
  g.add(hb.sprite);

  g.position.set(x, y, z);
  scene.add(g);

  const baseSpeed = (isPursuitTarget ? 64 : 52) * speedMult;
  const heading = Math.random() * Math.PI * 2;
  const vel = new THREE.Vector3(Math.sin(heading) * baseSpeed, 0, Math.cos(heading) * baseSpeed);

  const enemy = {
    id: Math.random().toString(36).slice(2),
    type: 'jet',
    name: isPursuitTarget ? 'ACE BANDIT SU-57' : 'SU-57 PHANTOM JET',
    mesh: g,
    vel,
    hitRadius: 5.4,
    aimOffsetY: 0.2,
    hp: isPursuitTarget ? 115 : 68,
    mhp: isPursuitTarget ? 115 : 68,
    pts: isPursuitTarget ? 900 : 420,
    spd: baseSpeed,
    waypoint: new THREE.Vector3((Math.random() - 0.5) * 600, 45 + Math.random() * 115, (Math.random() - 0.5) * 600),
    maneuverTimer: 2.2 + Math.random() * 2.0,
    shootCD: 1.4 + Math.random() * 1.2,
    flybyCD: 0,
    stunTimer: 0,
    isPursuitTarget,
    targetMode: 'player',
    hb,
  };
  updateEnemyHealthBar(enemy);
  return enemy;
}

// ==================== NEW: WASP KAMIKAZE SWARM DRONE ====================
export function createSwarmDrone(scene, mats, x, y, z, speedMult = 1.0) {
  const g = new THREE.Group();

  const body = new THREE.Mesh(new THREE.OctahedronGeometry(1.15, 0), mats.shared.enemyDroneMat);
  body.scale.set(1.2, 0.6, 1.8);
  g.add(body);

  const core = new THREE.Mesh(new THREE.SphereGeometry(0.52, 8, 8), mats.shared.enemyDroneCoreMat);
  core.position.z = 0.65;
  g.add(core);

  for (let s = -1; s <= 1; s += 2) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.08, 0.9), mats.shared.enemyDroneMat);
    fin.position.set(s * 1.2, 0, -0.35);
    fin.rotation.y = s * 0.4;
    g.add(fin);
  }

  const hb = createHealthBarSprite(3.2, 0.44);
  hb.sprite.position.y = 2.0;
  g.add(hb.sprite);

  g.position.set(x, y, z);
  scene.add(g);

  const enemy = {
    id: Math.random().toString(36).slice(2),
    type: 'drone',
    name: 'WASP KAMIKAZE DRONE',
    mesh: g,
    vel: new THREE.Vector3(),
    hitRadius: 3.6,
    aimOffsetY: 0,
    hp: 24,
    mhp: 24,
    pts: 190,
    spd: 39 * speedMult,
    shootCD: 99, // Detonates on contact!
    stunTimer: 0,
    targetMode: 'player',
    hb,
  };
  updateEnemyHealthBar(enemy);
  return enemy;
}

// ==================== T3 TANK ====================
export function createTank(scene, mats, x, z, targetMode = 'player') {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(3.8, 1.3, 5.4), mats.darkMetalMat);
  body.position.y = 0.75;
  body.castShadow = true;
  g.add(body);

  for (let s = -1; s <= 1; s += 2) {
    const track = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.95, 5.8), mats.rubberMat);
    track.position.set(s * 1.9, 0.48, 0);
    g.add(track);
  }

  const turretGroup = new THREE.Group();
  turretGroup.position.set(0, 1.45, 0.2);
  turretGroup.add(new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.45, 0.95, 10), mats.darkMetalMat));
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 4.0, 8), mats.chromeMat);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.22, 2.2);
  turretGroup.add(barrel);
  g.add(turretGroup);

  const hb = createHealthBarSprite(4.2, 0.52);
  hb.sprite.position.y = 3.2;
  g.add(hb.sprite);

  g.position.set(x, getTerrainHeight(x, z), z);
  scene.add(g);

  const enemy = {
    id: Math.random().toString(36).slice(2),
    type: 'tank',
    name: 'T3 FLAK TANK',
    mesh: g,
    vel: new THREE.Vector3(),
    turretGroup,
    hitRadius: 4.0,
    aimOffsetY: 1.2,
    hp: 72,
    mhp: 72,
    pts: 180,
    spd: 11,
    dir: Math.random() * Math.PI * 2,
    moveTimer: 0,
    shootCD: 1.5 + Math.random() * 1.2,
    stunTimer: 0,
    targetMode,
    hb,
  };
  updateEnemyHealthBar(enemy);
  return enemy;
}

// ==================== SA-15 SAM BATTERY ====================
export function createSAM(scene, mats, x, z, targetMode = 'player') {
  const g = new THREE.Group();
  const truck = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.5, 6.4), mats.darkMetalMat);
  truck.position.y = 0.85;
  truck.castShadow = true;
  g.add(truck);

  for (let s = -1; s <= 1; s += 2) {
    for (let w = -1; w <= 1; w++) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.44, 0.45, 10), mats.rubberMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(s * 1.7, 0.44, w * 2.1);
      g.add(wheel);
    }
  }

  const radarPod = new THREE.Group();
  radarPod.position.set(0, 1.9, -0.5);
  const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.42, 0.42, 10), mats.chromeMat);
  dish.rotation.x = Math.PI / 3;
  radarPod.add(dish);
  for (let s = -1; s <= 1; s += 2) {
    const tube = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.65, 3.5), mats.darkMetalMat);
    tube.position.set(s * 0.75, 0.25, 0.8);
    tube.rotation.x = -0.35;
    radarPod.add(tube);
  }
  const samLight = new THREE.Mesh(new THREE.SphereGeometry(0.28, 6, 6), mats.shared.samMat);
  samLight.position.set(0, 0.95, 0);
  radarPod.add(samLight);
  g.add(radarPod);

  const hb = createHealthBarSprite(4.4, 0.52);
  hb.sprite.position.y = 3.8;
  g.add(hb.sprite);

  g.position.set(x, getTerrainHeight(x, z), z);
  scene.add(g);

  const enemy = {
    id: Math.random().toString(36).slice(2),
    type: 'sam',
    name: 'SA-15 SAM BATTERY',
    mesh: g,
    vel: new THREE.Vector3(),
    radarPod,
    hitRadius: 4.2,
    aimOffsetY: 1.5,
    hp: 62,
    mhp: 62,
    pts: 300,
    spd: 0,
    dir: Math.random() * Math.PI * 2,
    moveTimer: 0,
    shootCD: 3.6 + Math.random() * 2.2,
    stunTimer: 0,
    targetMode,
    hb,
  };
  updateEnemyHealthBar(enemy);
  return enemy;
}

// ==================== KA-90 VIPER ATTACK GUNSHIP ====================
export function createEnemyHeli(scene, mats, x, z, targetMode = 'player', speedMult = 1.0) {
  const g = new THREE.Group();
  const fuse = new THREE.Mesh(new THREE.BoxGeometry(1.85, 1.5, 6.4), mats.shared.enemyHeliMat);
  fuse.castShadow = true;
  g.add(fuse);

  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.9, 1.6, 8), mats.darkMetalMat);
  nose.rotation.x = Math.PI / 2;
  nose.position.z = 3.8;
  g.add(nose);

  const boom = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.55, 4.8), mats.shared.enemyHeliMat);
  boom.position.set(0, 0.22, -4.8);
  g.add(boom);

  const strobe = new THREE.Mesh(new THREE.SphereGeometry(0.24, 6, 6), mats.shared.samMat);
  strobe.position.set(0, 1.1, -6.8);
  g.add(strobe);

  const rotor = new THREE.Group();
  rotor.position.set(0, 1.05, 0.5);
  for (let i = 0; i < 4; i++) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.04, 6.2), mats.rotorBladeMat);
    blade.rotation.y = (i / 4) * Math.PI * 2;
    rotor.add(blade);
  }
  g.add(rotor);

  const hb = createHealthBarSprite(4.6, 0.55);
  hb.sprite.position.y = 3.2;
  g.add(hb.sprite);

  const startAlt = 26 + Math.random() * 36;
  g.position.set(x, startAlt, z);
  scene.add(g);

  const enemy = {
    id: Math.random().toString(36).slice(2),
    type: 'heli',
    name: 'KA-90 VIPER GUNSHIP',
    mesh: g,
    vel: new THREE.Vector3(),
    rotor,
    hitRadius: 4.5,
    aimOffsetY: 0.4,
    hp: 65,
    mhp: 65,
    pts: 280,
    spd: 30 * speedMult,
    orbitAngle: Math.random() * Math.PI * 2,
    orbitRadius: 56 + Math.random() * 44,
    tAlt: 28 + Math.random() * 44,
    shootCD: 1.2 + Math.random() * 1.0,
    stunTimer: 0,
    targetMode,
    hb,
  };
  updateEnemyHealthBar(enemy);
  return enemy;
}

// ==================== ARMORED CONVOY ====================
export function createConvoy(scene, mats, x, z, targetMode = 'player') {
  const g = new THREE.Group();
  const cab = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.7, 2.3), mats.darkMetalMat);
  cab.position.set(0, 1.05, 1.9);
  cab.castShadow = true;
  g.add(cab);

  const trailer = new THREE.Mesh(new THREE.BoxGeometry(2.8, 2.2, 4.8), mats.shared.enemyConvoyMat);
  trailer.position.set(0, 1.3, -1.5);
  trailer.castShadow = true;
  g.add(trailer);

  const hb = createHealthBarSprite(4.0, 0.5);
  hb.sprite.position.y = 3.4;
  g.add(hb.sprite);

  g.position.set(x, getTerrainHeight(x, z), z);
  scene.add(g);

  const enemy = {
    id: Math.random().toString(36).slice(2),
    type: 'convoy',
    name: 'SUPPLY CONVOY',
    mesh: g,
    vel: new THREE.Vector3(),
    hitRadius: 4.2,
    aimOffsetY: 1.2,
    hp: 46,
    mhp: 46,
    pts: 180,
    spd: 14,
    dir: Math.random() * Math.PI * 2,
    moveTimer: 0,
    shootCD: 3.4,
    stunTimer: 0,
    targetMode,
    hb,
  };
  updateEnemyHealthBar(enemy);
  return enemy;
}

// ==================== MULTI-PHASE LEVIATHAN SKY FORTRESS BOSS ====================
export function createBoss(scene, mats, x, z, waveNum = 1) {
  const g = new THREE.Group();
  const hull = new THREE.Mesh(new THREE.BoxGeometry(19, 5.2, 32), mats.shared.bossHullMat);
  hull.castShadow = true;
  g.add(hull);

  const bridge = new THREE.Mesh(new THREE.BoxGeometry(7, 3.2, 9), mats.darkMetalMat);
  bridge.position.set(0, 3.8, -4);
  g.add(bridge);

  const core = new THREE.Mesh(new THREE.SphereGeometry(2.6, 12, 10), mats.shared.bossGlowMat);
  core.position.set(0, -1.8, 5);
  g.add(core);

  const shieldMesh = new THREE.Mesh(new THREE.SphereGeometry(18.5, 16, 12), mats.shared.bossShieldMat);
  shieldMesh.visible = false;
  g.add(shieldMesh);

  const rotors = [];
  for (let sX = -1; sX <= 1; sX += 2) {
    for (let sZ = -1; sZ <= 1; sZ += 2) {
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(5.2, 1.0, 1.6), mats.darkMetalMat);
      pylon.position.set(sX * 11.5, 0.7, sZ * 9);
      g.add(pylon);

      const rHub = new THREE.Group();
      rHub.position.set(sX * 14.2, 1.4, sZ * 9);
      for (let b = 0; b < 4; b++) {
        const bl = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.1, 10.8), mats.rotorBladeMat);
        bl.rotation.y = (b / 4) * Math.PI * 2;
        rHub.add(bl);
      }
      g.add(rHub);
      rotors.push(rHub);
    }
  }

  const hb = createHealthBarSprite(15, 1.4);
  hb.sprite.position.y = 9.5;
  g.add(hb.sprite);

  g.position.set(x, 62, z);
  scene.add(g);

  const bossHp = 650 + Math.max(0, waveNum - 1) * 140;
  const enemy = {
    id: Math.random().toString(36).slice(2),
    type: 'boss',
    name: 'LEVIATHAN SKY FORTRESS',
    mesh: g,
    vel: new THREE.Vector3(),
    rotors,
    shieldMesh,
    phase2Triggered: false,
    hitRadius: 13.0,
    aimOffsetY: 0,
    hp: bossHp,
    mhp: bossHp,
    pts: 3200,
    spd: 14,
    shootCD: 0.9,
    stunTimer: 0,
    targetMode: 'player',
    hb,
  };
  updateEnemyHealthBar(enemy);
  return enemy;
}
