import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { AIRCRAFT_LIST, DIFFICULTIES, WEATHER_NAMES } from '../config/gameConfig.js';
import { AudioEngine } from './AudioEngine.js';
import { createMaterialLibrary } from './Materials.js';
import { ObjectPool } from './ObjectPool.js';
import { createAircraft } from './HelicopterBuilder.js';
import {
  buildWorld,
  CARRIER_POS,
  getSurfaceHeightAt,
  getTerrainHeight,
  SKY_CEILING,
  WORLD_BOUND,
} from './WorldBuilder.js';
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
} from './EnemyFactory.js';
import { WeatherSystem } from './WeatherSystem.js';
import { computeAutoPilotActions } from './AutoPilotAI.js';

const UP_VEC = new THREE.Vector3(0, 1, 0);

function distPointToSegmentSq(point, a, b) {
  const ab = b.clone().sub(a);
  const lenSq = ab.lengthSq();
  if (lenSq < 1e-6) return point.distanceToSquared(a);
  const t = Math.max(0, Math.min(1, point.clone().sub(a).dot(ab) / lenSq));
  const closest = a.clone().addScaledVector(ab, t);
  return point.distanceToSquared(closest);
}

function getDifficultyConfig(diffId) {
  return DIFFICULTIES.find((d) => d.id === diffId) || DIFFICULTIES[1];
}

function getAircraftConfig(aircraftId) {
  return AIRCRAFT_LIST.find((a) => a.id === aircraftId) || AIRCRAFT_LIST[1];
}

export class GameEngine {
  constructor(container, initialSettings, callbacks = {}) {
    this.container = container;
    this.settings = { ...initialSettings };
    this.callbacks = callbacks;
    this.disposed = false;
    this.paused = false;

    this.diff = getDifficultyConfig(this.settings.difficulty);
    this.aircraftSpec = getAircraftConfig(this.settings.aircraft);

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.2;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x071224, 0.0014);

    this.camera = new THREE.PerspectiveCamera(50, width / height, 0.25, 1650);
    this.camera.position.set(0, 56, -24);

    this.orbitControls = new OrbitControls(this.camera, this.renderer.domElement);
    this.orbitControls.enableDamping = true;
    this.orbitControls.dampingFactor = 0.06;
    this.orbitControls.enabled = false;

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.52, 0.35, 0.88);
    this.bloomPass.enabled = Boolean(this.settings.bloomEnabled);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    // Lighting
    this.hemiLight = new THREE.HemisphereLight(0x90c6f8, 0x0e1826, 1.42);
    this.scene.add(this.hemiLight);

    this.dirLight = new THREE.DirectionalLight(0xffc396, 3.1);
    this.dirLight.position.set(120, 190, 80);
    this.dirLight.castShadow = true;
    this.dirLight.shadow.mapSize.set(2048, 2048);
    this.dirLight.shadow.camera.near = 20;
    this.dirLight.shadow.camera.far = 650;
    const dRange = 220;
    this.dirLight.shadow.camera.left = -dRange;
    this.dirLight.shadow.camera.right = dRange;
    this.dirLight.shadow.camera.top = dRange;
    this.dirLight.shadow.camera.bottom = -dRange;
    this.dirLight.shadow.bias = -0.0005;
    this.scene.add(this.dirLight);

    this.rimLight = new THREE.DirectionalLight(0x00ccff, 1.5);
    this.rimLight.position.set(-90, 75, -90);
    this.scene.add(this.rimLight);

    this.lightningLight = new THREE.DirectionalLight(0xffffff, 0);
    this.lightningLight.position.set(0, 220, 0);
    this.scene.add(this.lightningLight);

    this.buildSkyEnvironment();

    // Core systems
    this.audio = new AudioEngine(this.settings.masterVolume);
    this.mats = createMaterialLibrary(this.settings.skin);
    this.pool = new ObjectPool(this.scene);
    this.world = buildWorld(this.scene, this.mats);
    this.weather = new WeatherSystem(this.scene, this.lightningLight, {
      onWeatherChange: (name) => {
        this.state.weatherName = name;
        this.pushComms(`METOC: Sky conditions shifting to ${name}`);
        this.emitHud(true);
      },
      onLightning: (active) => {
        if (active) this.audio.playExplosion(1.1);
        if (this.callbacks.onLightning) this.callbacks.onLightning(active);
      },
    });

    // Solo Player Aircraft (NO wingman next to player!)
    this.player = null;
    this.mountPlayerAircraft(this.settings.aircraft);

    // 3D Speed-Line Wind Streaks & EMP Dome VFX
    this.initSpeedLines();
    this.empDome = new THREE.Mesh(this.mats.shared.empDomeGeo, this.mats.shared.empDomeMat);
    this.empDome.visible = false;
    this.scene.add(this.empDome);
    this.empVisual = { active: false, life: 0, maxLife: 0.65 };

    // Entity collections
    this.enemies = [];
    this.projectiles = [];
    this.flareDecoys = [];
    this.debrisChunks = [];
    this.supplyCrates = [];
    this.rocketQueue = [];

    // Input state
    this.keys = {};
    this.mouseButtons = { left: false, right: false };
    this.reticleNdc = { x: 0, y: 0.04 };
    this.pointerLocked = false;
    this.raycaster = new THREE.Raycaster();
    this.aimWorldPos = new THREE.Vector3(0, 48, 120);

    // Camera physics
    this.camPos = new THREE.Vector3(0, 56, -24);
    this.camVel = new THREE.Vector3();
    this.camLookTarget = new THREE.Vector3(0, 48, 30);
    this.baseFov = 50;

    // Scratch vectors
    this._tmpVec1 = new THREE.Vector3();
    this._tmpVec2 = new THREE.Vector3();
    this._tmpVec3 = new THREE.Vector3();

    const maxHP = Math.round(this.diff.playerMaxHP * this.aircraftSpec.flight.hpBonus);
    const maxShield = Math.round((this.diff.playerMaxShield || 120) * (this.aircraftSpec.id === 'titan' ? 1.2 : 1.0));

    this.state = {
      mode: this.settings.mode,
      aircraft: this.settings.aircraft,
      active: true,
      over: false,
      victory: false,
      flir: false,
      camMode: 'chase',
      activeWeapon: 'gun',
      weatherName: WEATHER_NAMES[0],
      music: Boolean(this.settings.musicEnabled),
      autoPlay: Boolean(this.settings.autoPlay),
      aiStatus: '',
      score: 0,
      kills: 0,
      wave: 1,
      streak: 0,
      streakTimer: 0,
      bldKills: 0,
      bossesDestroyed: 0,
      shotsFired: 0,
      shotsHit: 0,
      playerHP: maxHP,
      maxPlayerHP: maxHP,
      playerShield: maxShield,
      maxPlayerShield: maxShield,
      shieldRegenDelay: 0,
      hitInvulnTimer: 0,
      collisionCD: 0,
      spawnGraceTimer: 2.5,
      carrierHP: this.diff.carrierMaxHP,
      maxCarrierHP: this.diff.carrierMaxHP,
      ammoRkt: this.aircraftSpec.flight.rocketAmmo,
      maxAmmoRkt: 96,
      ammoMsl: this.aircraftSpec.flight.missileAmmo,
      maxAmmoMsl: 18,
      ammoFlr: 18,
      maxAmmoFlr: 24,
      nitro: this.aircraftSpec.flight.maxNitro,
      maxNitro: this.aircraftSpec.flight.maxNitro,
      wasBoosting: false,
      gunHeat: 0,
      gunOverheated: false,
      empCD: 0,
      empMaxCD: 14,
      evadeCD: 0,
      evadeTimer: 0,
      evadeDir: 1,
      pursuitTimer: 0,
      pursuitTargetsLeft: 0,
      slowMoTimer: 0,
      rwrBeepTimer: 0,
      lowHpBeepTimer: 0,
      yaw: 0,
      vel: new THREE.Vector3(),
      shake: 0,
      fireCD: 0,
      rktCD: 0,
      mslCD: 0,
      flrCD: 0,
      waveTimer: 0,
      waveClearAnnounced: false,
      repairing: false,
      muzzleTimer: 0,
      lockTarget: null,
      lastLockId: null,
      samWarning: false,
      gearExt: false,
      gearAngle: 1,
      spotlight: true,
      achievements: new Set(),
      commsText: 'COMMAND: Solo intercept cleared for launch. Hunt down hostiles!',
      commsTimer: 4.0,
    };

    this.clock = new THREE.Clock();
    this.elapsed = 0;
    this.hudSyncAccum = 0;
    this.radarCanvas = null;

    this.bindEvents();
    this.resetGame();

    this.audio.setAircraftType(this.player.isJet);
    this.audio.init();
    if (this.settings.musicEnabled) {
      this.audio.setMusic(true);
    }

    this.rafId = requestAnimationFrame(this.animate);
  }

  mountPlayerAircraft(aircraftId) {
    let prevPos = new THREE.Vector3(0, 48, 0);
    let prevYaw = 0;
    if (this.player) {
      prevPos.copy(this.player.root.position);
      prevYaw = this.player.root.rotation.y;
      if (this.player.spotTarget) this.scene.remove(this.player.spotTarget);
      if (this.player.ownMaterials) {
        this.player.ownMaterials.forEach((m) => m.dispose());
      }
      this.player.root.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
      });
      this.scene.remove(this.player.root);
    }
    this.aircraftSpec = getAircraftConfig(aircraftId);
    this.player = createAircraft(this.scene, this.mats, aircraftId, { enableSpotLight: true });
    this.player.root.position.copy(prevPos);
    this.player.root.rotation.y = prevYaw;
    if (this.audio) this.audio.setAircraftType(this.player.isJet);
  }

  initSpeedLines() {
    this.speedLineCount = 150;
    const positions = new Float32Array(this.speedLineCount * 6);
    this.speedLineSeeds = [];
    for (let i = 0; i < this.speedLineCount; i++) {
      this.speedLineSeeds.push({
        angle: Math.random() * Math.PI * 2,
        radius: 6 + Math.random() * 24,
        offset: Math.random() * 80,
      });
    }
    this.speedLineGeo = new THREE.BufferGeometry();
    this.speedLineGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.speedLineMat = new THREE.LineBasicMaterial({
      color: 0x9ceeff,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.speedLines = new THREE.LineSegments(this.speedLineGeo, this.speedLineMat);
    this.speedLines.frustumCulled = false;
    this.scene.add(this.speedLines);
  }

  updateSpeedLines(dt, speedRatio, isBoosting) {
    const intensity = Math.max(0, Math.min(1, (speedRatio - 0.55) * 1.45 + (isBoosting ? 0.55 : 0)));
    this.speedLineMat.opacity += (intensity * 0.52 - this.speedLineMat.opacity) * Math.min(1, dt * 8);
    if (this.speedLineMat.opacity < 0.02) {
      this.speedLines.visible = false;
      return;
    }
    this.speedLines.visible = true;

    const fwd = new THREE.Vector3();
    this.camera.getWorldDirection(fwd);
    const right = new THREE.Vector3().crossVectors(fwd, UP_VEC).normalize();
    const up = new THREE.Vector3().crossVectors(right, fwd).normalize();

    const arr = this.speedLineGeo.attributes.position.array;
    const streakLen = 3.5 + intensity * 9.5;
    const moveSpd = 85 + intensity * 165;

    for (let i = 0; i < this.speedLineCount; i++) {
      const seed = this.speedLineSeeds[i];
      seed.offset -= moveSpd * dt;
      if (seed.offset < -10) {
        seed.offset = 70 + Math.random() * 25;
        seed.angle = Math.random() * Math.PI * 2;
        seed.radius = 6 + Math.random() * 24;
      }

      const cx = Math.cos(seed.angle) * seed.radius;
      const cy = Math.sin(seed.angle) * seed.radius;
      const base = this._tmpVec1
        .copy(this.camera.position)
        .addScaledVector(fwd, seed.offset)
        .addScaledVector(right, cx)
        .addScaledVector(up, cy);

      const tail = this._tmpVec2.copy(base).addScaledVector(fwd, -streakLen);
      const idx = i * 6;
      arr[idx] = base.x;
      arr[idx + 1] = base.y;
      arr[idx + 2] = base.z;
      arr[idx + 3] = tail.x;
      arr[idx + 4] = tail.y;
      arr[idx + 5] = tail.z;
    }
    this.speedLineGeo.attributes.position.needsUpdate = true;
  }

  buildSkyEnvironment() {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envScene = new THREE.Scene();
    const skyGeo = new THREE.SphereGeometry(950, 32, 24);

    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d');
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0.0, '#030b1c');
    grad.addColorStop(0.38, '#0c2344');
    grad.addColorStop(0.52, '#244b74');
    grad.addColorStop(0.6, '#182b45');
    grad.addColorStop(1.0, '#040811');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);

    const glow = ctx.createLinearGradient(0, 118, 0, 152);
    glow.addColorStop(0, 'rgba(255, 130, 75, 0)');
    glow.addColorStop(0.5, 'rgba(255, 155, 88, 0.52)');
    glow.addColorStop(1, 'rgba(255, 130, 75, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 118, 256, 34);

    this.skyTex = new THREE.CanvasTexture(c);
    this.skyTex.colorSpace = THREE.SRGBColorSpace;
    const skyMat = new THREE.MeshBasicMaterial({ map: this.skyTex, side: THREE.BackSide });
    envScene.add(new THREE.Mesh(skyGeo, skyMat));

    this.envRT = pmrem.fromScene(envScene);
    this.scene.environment = this.envRT.texture;
    this.scene.background = this.skyTex;

    skyGeo.dispose();
    skyMat.dispose();
    pmrem.dispose();
  }

  setRadarCanvas(canvas) {
    this.radarCanvas = canvas;
  }

  updateSettings(partial) {
    this.settings = { ...this.settings, ...partial };

    if (partial.skin) {
      this.mats.applyLivery(partial.skin);
    }
    if (partial.aircraft && partial.aircraft !== this.state.aircraft) {
      this.state.aircraft = partial.aircraft;
      this.mountPlayerAircraft(partial.aircraft);
      const newMax = Math.round(this.diff.playerMaxHP * this.aircraftSpec.flight.hpBonus);
      const ratio = this.state.playerHP / Math.max(1, this.state.maxPlayerHP);
      this.state.maxPlayerHP = newMax;
      this.state.playerHP = Math.min(newMax, Math.round(ratio * newMax));
      const newMaxShield = Math.round((this.diff.playerMaxShield || 120) * (this.aircraftSpec.id === 'titan' ? 1.2 : 1.0));
      const sRatio = this.state.playerShield / Math.max(1, this.state.maxPlayerShield);
      this.state.maxPlayerShield = newMaxShield;
      this.state.playerShield = Math.min(newMaxShield, Math.round(sRatio * newMaxShield));
      this.state.maxNitro = this.aircraftSpec.flight.maxNitro;
      this.state.nitro = Math.min(this.state.maxNitro, this.state.nitro);
      this.pushComms(`HANGAR LINK: Swapped airframe to ${this.aircraftSpec.name}!`);
    }
    if (partial.difficulty) {
      this.diff = getDifficultyConfig(partial.difficulty);
      const newMax = Math.round(this.diff.playerMaxHP * this.aircraftSpec.flight.hpBonus);
      const hpRatio = this.state.playerHP / Math.max(1, this.state.maxPlayerHP);
      this.state.maxPlayerHP = newMax;
      this.state.playerHP = Math.min(newMax, Math.round(hpRatio * newMax));
      const newMaxShield = Math.round((this.diff.playerMaxShield || 120) * (this.aircraftSpec.id === 'titan' ? 1.2 : 1.0));
      const sRatio = this.state.playerShield / Math.max(1, this.state.maxPlayerShield);
      this.state.maxPlayerShield = newMaxShield;
      this.state.playerShield = Math.min(newMaxShield, Math.round(sRatio * newMaxShield));
      this.state.maxCarrierHP = this.diff.carrierMaxHP;
    }
    if (typeof partial.masterVolume === 'number') {
      this.audio.setVolume(partial.masterVolume);
    }
    if (typeof partial.musicEnabled === 'boolean') {
      this.state.music = partial.musicEnabled;
      this.audio.setMusic(partial.musicEnabled);
    }
    if (typeof partial.bloomEnabled === 'boolean') {
      this.bloomPass.enabled = partial.bloomEnabled;
    }
    if (typeof partial.autoPlay === 'boolean') {
      this.state.autoPlay = partial.autoPlay;
      if (!partial.autoPlay) this.state.aiStatus = '';
    }
    this.emitHud(true);
  }

  setPaused(paused) {
    this.paused = paused;
    this.audio.setPaused(paused);
    if (paused) {
      this.keys = {};
      this.mouseButtons.left = false;
      this.mouseButtons.right = false;
      if (document.pointerLockElement === this.renderer.domElement) {
        try {
          document.exitPointerLock();
        } catch {
          // Ignore
        }
      }
    } else {
      this.audio.init();
      this.clock.getDelta();
    }
  }

  toggleFlir() {
    this.state.flir = !this.state.flir;
    this.scene.fog.color.setHex(this.state.flir ? 0x00240b : 0x071224);
    this.pushComms(`OPTICS: FLIR Thermal ${this.state.flir ? 'ENGAGED' : 'OFFLINE'}`);
    this.emitHud(true);
  }

  cycleCamera() {
    if (this.state.camMode === 'chase') {
      this.state.camMode = 'cockpit';
      this.orbitControls.enabled = false;
    } else if (this.state.camMode === 'cockpit') {
      this.state.camMode = 'orbit';
      this.orbitControls.enabled = true;
    } else {
      this.state.camMode = 'chase';
      this.orbitControls.enabled = false;
    }
    this.pushComms(`CAMERA: ${this.state.camMode.toUpperCase()} VIEW`);
    this.emitHud(true);
  }

  toggleGear() {
    this.state.gearExt = !this.state.gearExt;
    this.pushComms(`LANDING GEAR: ${this.state.gearExt ? 'DEPLOYED' : 'RETRACTED'}`);
  }

  toggleSpotlight() {
    this.state.spotlight = !this.state.spotlight;
    if (this.player.spotLight) {
      this.player.spotLight.intensity = this.state.spotlight ? 7.5 : 0.0;
    }
    this.pushComms(`SEARCHLIGHT: ${this.state.spotlight ? 'ON' : 'OFF'}`);
  }

  toggleMusic() {
    const next = !this.state.music;
    this.state.music = next;
    this.settings.musicEnabled = next;
    this.audio.setMusic(next);
    if (this.callbacks.onMusicChange) this.callbacks.onMusicChange(next);
    this.emitHud(true);
  }

  toggleAutoPlay() {
    const next = !this.state.autoPlay;
    this.state.autoPlay = next;
    this.settings.autoPlay = next;
    if (!next) {
      this.state.aiStatus = '';
      this.mouseButtons.left = false;
      this.mouseButtons.right = false;
    }
    this.showBanner(
      next ? 'AI AUTOPILOT ENGAGED // WATCH OR PRESS [T]' : 'MANUAL PILOT CONTROL RESTORED',
      next ? 'info' : 'victory',
      2000
    );
    this.pushComms(
      next
        ? 'AI AUTOPILOT: Tactical combat AI taking stick & weapons!'
        : 'PILOT OVERRIDE: Manual flight and weapons control active.'
    );
    if (this.callbacks.onAutoPlayChange) this.callbacks.onAutoPlayChange(next);
    this.emitHud(true);
  }

  cycleWeather() {
    const w = this.weather.cycleWeather();
    this.pushComms(`WEATHER: Cycled to ${w}`);
  }

  selectWeapon(wpn) {
    this.state.activeWeapon = wpn;
    this.emitHud(true);
  }

  togglePointerLock() {
    if (document.pointerLockElement === this.renderer.domElement) {
      try {
        document.exitPointerLock();
      } catch {
        // Ignore
      }
    } else {
      try {
        this.renderer.domElement.requestPointerLock();
      } catch {
        // Ignore
      }
    }
  }

  // ==================== NEW SPECIAL ABILITIES: BARREL ROLL & EMP SHOCKWAVE ====================
  triggerBarrelRoll() {
    const s = this.state;
    if (s.evadeCD > 0 || s.evadeTimer > 0 || s.over || this.paused) return;
    s.evadeTimer = 0.56;
    s.evadeCD = 2.4;
    const strafeLeft = Boolean(this.keys['KeyA'] || this.keys['ArrowLeft']);
    const strafeRight = Boolean(this.keys['KeyD'] || this.keys['ArrowRight']);
    s.evadeDir = strafeLeft ? -1 : strafeRight ? 1 : Math.random() < 0.5 ? 1 : -1;

    const right = new THREE.Vector3(-Math.cos(s.yaw), 0, Math.sin(s.yaw));
    s.vel.addScaledVector(right, s.evadeDir * 52);

    // Genuinely break lock on all incoming enemy homing missiles within 150m!
    let broken = 0;
    for (let i = 0; i < this.projectiles.length; i++) {
      const p = this.projectiles[i];
      if (!p.isFriendly && p.homing && p.mesh.position.distanceTo(this.player.root.position) < 150) {
        p.homing = false;
        p.divertedByFlare = true;
        p.vel.addScaledVector(right, -s.evadeDir * 24);
        broken++;
      }
    }

    s.shake = Math.max(s.shake, 0.22);
    this.audio.playBarrelRoll();
    this.pool.spawnExplosion(this.player.root.position, 1.3, 0x00eeff);
    this.pushComms(
      broken > 0
        ? `EVADE: Barrel roll broke ${broken} missile lock${broken > 1 ? 's' : ''}!`
        : 'EVADE: 360° Barrel roll dodge maneuver!'
    );
    this.emitHud(true);
  }

  triggerEmpShockwave() {
    const s = this.state;
    if (s.empCD > 0 || s.over || this.paused) return;
    s.empCD = s.empMaxCD;
    s.shake = Math.max(s.shake, 0.55);

    this.empVisual = { active: true, life: 0.65, maxLife: 0.65 };
    this.empDome.visible = true;
    this.empDome.position.copy(this.player.root.position);
    this.empDome.scale.setScalar(2);
    this.mats.shared.empDomeMat.opacity = 0.85;
    this.audio.playEmpBlast();

    const EMP_RADIUS = 95;
    let neutralized = 0;

    // 1. Vaporize all incoming hostile missiles & shots in radius!
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      if (!p.isFriendly && p.mesh.position.distanceTo(this.player.root.position) < EMP_RADIUS) {
        this.pool.spawnExplosion(p.mesh.position, 1.2, 0x00eeff);
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
        neutralized++;
      }
    }

    // 2. Stun & damage nearby enemies, obliterate Kamikaze Drones!
    for (let j = this.enemies.length - 1; j >= 0; j--) {
      const e = this.enemies[j];
      const d = e.mesh.position.distanceTo(this.player.root.position);
      if (d < EMP_RADIUS) {
        e.stunTimer = 4.5;
        const empDmg = e.type === 'drone' ? 90 : e.type === 'boss' ? 45 : 34;
        this.damageEnemy(e, j, empDmg, e.mesh.position, false);
        neutralized++;
      }
    }

    if (neutralized > 0) {
      this.unlockAchievement('Swarm Breaker', 'Swarm Breaker', 'Vaporize missiles or drones with EMP Shockwave [Z]');
    }
    this.showBanner('EMP SHOCKWAVE DISCHARGED!', 'info', 1600);
    this.pushComms(`EMP BLAST: ${neutralized} threats disrupted or vaporized!`);
    this.emitHud(true);
  }

  pushComms(text) {
    this.state.commsText = text;
    this.state.commsTimer = 3.8;
    this.emitHud(true);
  }

  showBanner(text, tone = 'info', duration = 2600) {
    if (this.callbacks.onBanner) {
      this.callbacks.onBanner({ text, tone, duration, id: Date.now() + Math.random() });
    }
  }

  addKillFeed(name, pts) {
    if (this.callbacks.onKillFeed) {
      this.callbacks.onKillFeed({ name, pts, id: Date.now() + Math.random() });
    }
  }

  triggerHitMarker(isKill = false) {
    this.audio.playHitMarker(isKill);
    if (this.callbacks.onHitMarker) {
      this.callbacks.onHitMarker({ isKill, id: Date.now() + Math.random() });
    }
  }

  unlockAchievement(id, title, desc) {
    if (this.state.achievements.has(id)) return;
    this.state.achievements.add(id);
    if (this.callbacks.onAchievement) {
      this.callbacks.onAchievement({ id, title, desc });
    }
  }

  checkAchievements() {
    const s = this.state;
    if (s.kills >= 1) this.unlockAchievement('First Blood', 'First Blood', 'Eliminate your first hostile target');
    if (s.kills >= 25) this.unlockAchievement('Ace Pilot', 'Ace Pilot', 'Eliminate 25 hostiles in a solo sortie');
    if (s.bldKills >= 5) this.unlockAchievement('Demolisher', 'Demolisher', 'Collapse 5 skyscrapers with heavy ordnance');
    if (s.bossesDestroyed >= 1) this.unlockAchievement('Boss Slayer', 'Boss Slayer', 'Destroy a Leviathan Sky Fortress solo');

    if (s.streak === 3) this.showBanner('3X TRIPLE TAKEDOWN!', 'streak', 1700);
    else if (s.streak === 5) this.showBanner('5X SKY HUNTER RAMPAGE!', 'streak', 1900);
    else if (s.streak === 10) this.showBanner('10X UNSTOPPABLE ACE!', 'streak', 2200);
  }

  resetGame(modeOverride) {
    if (modeOverride) {
      this.settings.mode = modeOverride;
      this.state.mode = modeOverride;
    }

    this.enemies.forEach((e) => disposeEnemy(e, this.scene));
    this.enemies.length = 0;

    this.projectiles.forEach((p) => this.scene.remove(p.mesh));
    this.projectiles.length = 0;

    this.flareDecoys.forEach((f) => this.scene.remove(f.mesh));
    this.flareDecoys.length = 0;

    this.debrisChunks.forEach((c) => this.scene.remove(c.mesh));
    this.debrisChunks.length = 0;

    this.supplyCrates.forEach((c) => this.scene.remove(c.group));
    this.supplyCrates.length = 0;

    this.rocketQueue.length = 0;
    this.pool.clearActive();
    this.world.resetBuildings();
    this.weather.reset();

    this.diff = getDifficultyConfig(this.settings.difficulty);
    this.aircraftSpec = getAircraftConfig(this.settings.aircraft);
    const maxHP = Math.round(this.diff.playerMaxHP * this.aircraftSpec.flight.hpBonus);
    const maxShield = Math.round((this.diff.playerMaxShield || 120) * (this.aircraftSpec.id === 'titan' ? 1.2 : 1.0));

    const s = this.state;
    s.active = true;
    s.over = false;
    s.victory = false;
    s.score = 0;
    s.kills = 0;
    s.wave = 1;
    s.streak = 0;
    s.streakTimer = 0;
    s.bldKills = 0;
    s.bossesDestroyed = 0;
    s.shotsFired = 0;
    s.shotsHit = 0;
    s.playerHP = maxHP;
    s.maxPlayerHP = maxHP;
    s.playerShield = maxShield;
    s.maxPlayerShield = maxShield;
    s.shieldRegenDelay = 0;
    s.hitInvulnTimer = 0;
    s.collisionCD = 0;
    s.spawnGraceTimer = 2.6;
    s.carrierHP = this.diff.carrierMaxHP;
    s.maxCarrierHP = this.diff.carrierMaxHP;
    s.ammoRkt = this.aircraftSpec.flight.rocketAmmo;
    s.ammoMsl = this.aircraftSpec.flight.missileAmmo;
    s.ammoFlr = 18;
    s.nitro = this.aircraftSpec.flight.maxNitro;
    s.maxNitro = this.aircraftSpec.flight.maxNitro;
    s.gunHeat = 0;
    s.gunOverheated = false;
    s.empCD = 0;
    s.evadeCD = 0;
    s.evadeTimer = 0;
    s.pursuitTimer = 0;
    s.pursuitTargetsLeft = 0;
    s.slowMoTimer = 0;
    s.vel.set(0, 0, 0);
    s.shake = 0;
    s.fireCD = 0;
    s.rktCD = 0;
    s.mslCD = 0;
    s.flrCD = 0;
    s.waveTimer = 0;
    s.waveClearAnnounced = false;
    s.repairing = false;
    s.lockTarget = null;
    s.lastLockId = null;
    s.samWarning = false;
    s.gearExt = false;
    s.gearAngle = 1;
    s.achievements = new Set();

    // Launch HIGH IN THE SKY for immediate thrilling high-altitude action!
    if (s.mode === 'carrier') {
      s.yaw = Math.PI * 1.25;
      this.player.root.position.set(CARRIER_POS.x - 5, 34, CARRIER_POS.z + 20);
    } else if (s.mode === 'pursuit') {
      s.yaw = 0;
      this.player.root.position.set(0, 66, -40);
      s.vel.set(0, 0, 42); // Already flying forward at high speed!
    } else {
      s.yaw = 0;
      this.player.root.position.set(0, 48, 0);
      s.vel.set(0, 0, 22);
    }

    this.player.root.rotation.set(0, s.yaw, 0);
    this.player.body.rotation.set(0, 0, 0);

    const fwd = new THREE.Vector3(Math.sin(s.yaw), 0, Math.cos(s.yaw));
    this.camPos.copy(this.player.root.position).addScaledVector(fwd, -19).add(new THREE.Vector3(0, 6.5, 0));
    this.camVel.set(0, 0, 0);
    this.camLookTarget.copy(this.player.root.position).addScaledVector(fwd, 32);

    this.reticleNdc.x = 0;
    this.reticleNdc.y = 0.04;
    this.keys = {};
    this.mouseButtons.left = false;
    this.mouseButtons.right = false;
    this.paused = false;

    this.spawnWave();
    this.emitHud(true);
  }

  // ==================== WAVE & SKY PURSUIT SPAWNING ====================
  spawnWave() {
    const s = this.state;
    s.waveClearAnnounced = false;
    s.spawnGraceTimer = Math.max(s.spawnGraceTimer, 2.2);
    const spdMult = this.diff.enemySpeedMult;

    if (s.mode === 'pursuit') {
      const banditCount = Math.min(4, 1 + Math.floor((s.wave + 1) / 2));
      const droneCount = 1 + Math.min(4, s.wave);
      s.pursuitTimer = Math.max(48, 72 + this.diff.pursuitTimeBonus - (s.wave - 1) * 2 + banditCount * 10);
      s.pursuitTargetsLeft = banditCount;

      for (let i = 0; i < banditCount; i++) {
        const angle = (i - (banditCount - 1) / 2) * 0.45;
        const px = this.player.root.position.x + Math.sin(s.yaw + angle) * (135 + i * 28);
        const pz = this.player.root.position.z + Math.cos(s.yaw + angle) * (135 + i * 28);
        const py = 58 + Math.random() * 65;
        this.enemies.push(
          createInterceptorJet(this.scene, this.mats, px, py, pz, {
            isPursuitTarget: true,
            speedMult: spdMult * (1 + (s.wave - 1) * 0.05),
          })
        );
      }

      // Escort swarm drones spawned at a fair intercept distance + ground SAM trap
      for (let i = 0; i < droneCount; i++) {
        this.spawnSwarmDroneNearPlayer(225 + Math.random() * 90, spdMult);
      }
      for (let i = 0; i < Math.min(3, s.wave); i++) {
        this.spawnGroundEnemy('sam');
      }

      this.pushComms(`PURSUIT STAGE ${s.wave}: ${banditCount} Ace Bandits fleeing! Hit [SHIFT] Nitro & chase them down!`);
      this.showBanner(`SKY PURSUIT STAGE ${s.wave} // INTERCEPT FLEEING JETS!`, 'warning', 3000);
      return;
    }

    if (s.mode === 'freeroam') {
      this.pushComms('SKY ARENA: Soar up to 240m! Practice high-speed chases, barrel rolls & EMP!');
      this.showBanner('OPEN SKY ARENA // WEAPONS FREE', 'info', 2500);
      for (let i = 0; i < 3; i++) this.spawnJetNearPlayer(180, spdMult);
      for (let i = 0; i < 2; i++) this.spawnAirEnemy('heli', null, 'player', spdMult);
      for (let i = 0; i < 3; i++) this.spawnGroundEnemy(i % 2 === 0 ? 'tank' : 'sam');
      this.spawnGroundEnemy('convoy');
      return;
    }

    if (s.mode === 'carrier') {
      this.pushComms(`CVN-78 ALERT: Supersonic strike wave ${s.wave} inbound on carrier!`);
      this.showBanner(`CARRIER DEFENSE // WAVE ${s.wave}`, 'warning', 2600);
      for (let i = 0; i < 2 + Math.min(4, s.wave); i++) {
        this.spawnJetNearAnchor(CARRIER_POS, spdMult);
      }
      for (let i = 0; i < 2 + s.wave; i++) {
        this.spawnAirEnemy('heli', CARRIER_POS, i % 2 === 0 ? 'carrier' : 'player', spdMult);
      }
      for (let i = 0; i < 2 + s.wave; i++) {
        this.spawnSwarmDroneNearPlayer(160, spdMult);
      }
      if (s.wave % 3 === 0) {
        this.enemies.push(createBoss(this.scene, this.mats, CARRIER_POS.x - 160, CARRIER_POS.z - 160, s.wave));
      }
      return;
    }

    if (s.mode === 'boss' || (s.mode === 'survival' && s.wave % 4 === 0)) {
      this.enemies.push(createBoss(this.scene, this.mats, 0, 210, s.wave));
      for (let i = 0; i < 2 + Math.min(3, s.wave); i++) {
        this.spawnJetNearPlayer(180, spdMult);
      }
      for (let i = 0; i < 3; i++) {
        this.spawnSwarmDroneNearPlayer(150, spdMult);
      }
      this.pushComms('DANGER: Multi-Phase Leviathan Sky Fortress + Phantom Escorts detected!');
      this.showBanner('BOSS ASSAULT // LEVIATHAN SKY FORTRESS', 'danger', 3200);
      return;
    }

    // Hardcore Solo Wave Survival
    this.pushComms(`SOLO WAVE ${s.wave}: Phantom Jets, Swarm Drones & SAM batteries inbound!`);
    this.showBanner(`WAVE ${s.wave} // HIGH-ALTITUDE COMBAT`, 'info', 2500);

    const numJets = 1 + Math.min(4, Math.floor((s.wave + 1) / 2));
    const numDrones = 2 + Math.min(6, s.wave);
    const numHelis = 1 + Math.min(4, Math.floor(s.wave / 2));
    const numSAMs = 1 + Math.min(4, Math.floor((s.wave + 1) / 2));
    const numTanks = 1 + Math.min(4, s.wave);

    for (let i = 0; i < numJets; i++) this.spawnJetNearPlayer(175, spdMult);
    for (let i = 0; i < numDrones; i++) this.spawnSwarmDroneNearPlayer(155, spdMult);
    for (let i = 0; i < numHelis; i++) this.spawnAirEnemy('heli', null, 'player', spdMult);
    for (let i = 0; i < numSAMs; i++) this.spawnGroundEnemy('sam');
    for (let i = 0; i < numTanks; i++) this.spawnGroundEnemy('tank');
    if (s.wave % 2 === 1) this.spawnGroundEnemy('convoy');
  }

  spawnJetNearPlayer(dist = 180, speedMult = 1.0) {
    const a = Math.random() * Math.PI * 2;
    const x = THREE.MathUtils.clamp(this.player.root.position.x + Math.cos(a) * dist, -560, 560);
    const z = THREE.MathUtils.clamp(this.player.root.position.z + Math.sin(a) * dist, -560, 560);
    const y = 55 + Math.random() * 85;
    this.enemies.push(createInterceptorJet(this.scene, this.mats, x, y, z, { speedMult }));
  }

  spawnJetNearAnchor(anchor, speedMult = 1.0) {
    const a = Math.random() * Math.PI * 2;
    const x = THREE.MathUtils.clamp(anchor.x + Math.cos(a) * 190, -560, 560);
    const z = THREE.MathUtils.clamp(anchor.z + Math.sin(a) * 190, -560, 560);
    const y = 55 + Math.random() * 75;
    this.enemies.push(createInterceptorJet(this.scene, this.mats, x, y, z, { speedMult }));
  }

  spawnSwarmDroneNearPlayer(dist = 150, speedMult = 1.0) {
    const a = Math.random() * Math.PI * 2;
    const x = THREE.MathUtils.clamp(this.player.root.position.x + Math.cos(a) * dist, -580, 580);
    const z = THREE.MathUtils.clamp(this.player.root.position.z + Math.sin(a) * dist, -580, 580);
    const y = Math.max(28, this.player.root.position.y + (Math.random() - 0.5) * 40);
    this.enemies.push(createSwarmDrone(this.scene, this.mats, x, y, z, speedMult));
  }

  spawnGroundEnemy(type, targetMode = 'player') {
    for (let attempt = 0; attempt < 16; attempt++) {
      const a = Math.random() * Math.PI * 2;
      const r = 95 + Math.random() * 240;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      if (x > 160 && z > 160) continue;
      if (type === 'tank') this.enemies.push(createTank(this.scene, this.mats, x, z, targetMode));
      else if (type === 'sam') this.enemies.push(createSAM(this.scene, this.mats, x, z, targetMode));
      else this.enemies.push(createConvoy(this.scene, this.mats, x, z, targetMode));
      return;
    }
    const fx = -120 + Math.random() * 80;
    const fz = -120 + Math.random() * 80;
    if (type === 'tank') this.enemies.push(createTank(this.scene, this.mats, fx, fz, targetMode));
    else if (type === 'sam') this.enemies.push(createSAM(this.scene, this.mats, fx, fz, targetMode));
    else this.enemies.push(createConvoy(this.scene, this.mats, fx, fz, targetMode));
  }

  spawnAirEnemy(type, anchor = null, targetMode = 'player', speedMult = 1.0) {
    const center = anchor || this.player.root.position;
    const a = Math.random() * Math.PI * 2;
    const r = 110 + Math.random() * 140;
    const x = THREE.MathUtils.clamp(center.x + Math.cos(a) * r, -560, 560);
    const z = THREE.MathUtils.clamp(center.z + Math.sin(a) * r, -560, 560);
    if (type === 'heli') {
      this.enemies.push(createEnemyHeli(this.scene, this.mats, x, z, targetMode, speedMult));
    }
  }

  spawnSupplyCrate(pos) {
    const group = new THREE.Group();
    const box = new THREE.Mesh(this.mats.shared.crateGeo, this.mats.shared.crateMat);
    group.add(box);
    const ring = new THREE.Mesh(this.mats.shared.crateRingGeo, this.mats.shared.crateRingMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -0.5;
    group.add(ring);

    const gy = Math.max(getSurfaceHeightAt(pos.x, pos.z) + 12, Math.min(pos.y, 130));
    group.position.set(pos.x, gy, pos.z);
    this.scene.add(group);
    this.supplyCrates.push({ group, box, baseY: gy, life: 32 });
  }

  // ==================== WEAPONS (AIRCRAFT-SPECIFIC + LEAD AIM ASSIST) ====================
  getSmartAimPoint(origin, bulletSpeed = 240, useAssist = true) {
    if (useAssist && this.settings.aimAssist && this.state.lockTarget && this.state.lockTarget.hp > 0) {
      const target = this.state.lockTarget;
      const targetPos = target.mesh.position.clone();
      targetPos.y += target.aimOffsetY || 0.8;

      const dist = targetPos.distanceTo(origin);
      // Predictive lead for fast-moving jets!
      if (target.vel && target.vel.lengthSq() > 4) {
        const travelTime = Math.min(1.1, dist / Math.max(80, bulletSpeed));
        targetPos.addScaledVector(target.vel, travelTime * 0.85);
      }

      const aimDir = this._tmpVec1.subVectors(this.aimWorldPos, origin).normalize();
      const toTgt = this._tmpVec2.subVectors(targetPos, origin);
      const d2 = toTgt.length();
      if (d2 > 1 && d2 < 420) {
        toTgt.divideScalar(d2);
        const coneCos = Math.cos(THREE.MathUtils.degToRad(this.diff.aimAssistRadius));
        if (aimDir.dot(toTgt) > coneCos) {
          return targetPos;
        }
      }
    }
    return this.aimWorldPos.clone();
  }

  firePrimaryWeapon() {
    if (this.state.activeWeapon === 'rkt') this.fireRockets();
    else if (this.state.activeWeapon === 'msl') this.fireMissile();
    else this.fireGun();
  }

  fireGun() {
    const s = this.state;
    const f = this.aircraftSpec.flight;
    if (s.fireCD > 0 || s.gunOverheated || s.over || this.paused) return;

    s.fireCD = f.gunFireRate;
    s.gunHeat = Math.min(100, s.gunHeat + (f.gunType === 'railgun' ? 10 : f.gunType === 'heavy' ? 7 : 3.6));
    if (s.gunHeat >= 100) {
      s.gunOverheated = true;
      this.pushComms('WEAPONS: Primary barrel overheated! Cooling...');
    }

    const origin = new THREE.Vector3(0, -0.66, 4.9);
    this.player.body.localToWorld(origin);

    const aimPt = this.getSmartAimPoint(origin, f.gunSpeed, true);
    const baseDir = aimPt.sub(origin).normalize();

    const shots = f.gunType === 'twin' ? [-0.3, 0.3] : [0];
    shots.forEach((xOff) => {
      s.shotsFired++;
      const dir = baseDir.clone();
      const spread = f.gunType === 'railgun' ? 0.004 : 0.012;
      dir.x += (Math.random() - 0.5) * spread;
      dir.y += (Math.random() - 0.5) * spread;
      dir.normalize();

      const spawnPos = origin.clone();
      if (xOff !== 0) {
        const right = new THREE.Vector3(-Math.cos(s.yaw), 0, Math.sin(s.yaw));
        spawnPos.addScaledVector(right, xOff);
      }

      const geo =
        f.gunType === 'railgun'
          ? this.mats.shared.railBoltGeo
          : f.gunType === 'heavy'
            ? this.mats.shared.bulletHeavyGeo
            : this.mats.shared.bulletGeo;
      const mat =
        f.gunType === 'railgun'
          ? this.mats.shared.railBoltMat
          : f.gunType === 'heavy'
            ? this.mats.shared.bulletHeavyMat
            : this.mats.shared.bulletPlayerMat;

      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(spawnPos);
      mesh.quaternion.setFromUnitVectors(UP_VEC, dir);
      this.scene.add(mesh);

      this.projectiles.push({
        mesh,
        prevPos: spawnPos.clone(),
        vel: dir.multiplyScalar(f.gunSpeed),
        life: f.gunType === 'railgun' ? 1.4 : 1.7,
        dmg: f.gunDamage,
        splashRadius: f.gunType === 'heavy' ? 6.5 : 0,
        isFriendly: true,
        grav: f.gunType === 'railgun' ? 0 : 0.5,
        smoke: f.gunType === 'railgun',
        isHeavy: f.gunType === 'heavy' || f.gunType === 'railgun',
      });
    });

    s.muzzleTimer = 0.055;
    s.shake = Math.max(s.shake, f.gunType === 'railgun' ? 0.16 : f.gunType === 'heavy' ? 0.12 : 0.055);
    this.audio.playGun(f.gunType);
  }

  fireRockets() {
    const s = this.state;
    if (s.rktCD > 0 || s.ammoRkt <= 0 || s.over || this.paused) return;
    s.rktCD = 0.6;
    const burst = this.aircraftSpec.flight.rocketBurst || 4;
    for (let i = 0; i < burst; i++) {
      this.rocketQueue.push({
        delay: i * 0.075,
        side: i % 2 === 0 ? -1 : 1,
      });
    }
  }

  launchSingleRocket(side) {
    const s = this.state;
    if (s.ammoRkt <= 0 || s.over) return;
    s.ammoRkt--;
    s.shotsFired++;

    const origin = new THREE.Vector3(side * 2.0, -0.42, 1.5);
    this.player.body.localToWorld(origin);
    const aimPt = this.getSmartAimPoint(origin, 155, true);
    const dir = aimPt.sub(origin).normalize();

    const mesh = new THREE.Mesh(this.mats.shared.rocketGeo, this.mats.shared.rocketMat);
    mesh.position.copy(origin);
    mesh.quaternion.setFromUnitVectors(UP_VEC, dir);
    this.scene.add(mesh);

    this.projectiles.push({
      mesh,
      prevPos: origin.clone(),
      vel: dir.multiplyScalar(155),
      life: 3.2,
      dmg: 48,
      splashRadius: 16,
      isFriendly: true,
      grav: 0.75,
      smoke: true,
      isHeavy: true,
    });

    s.shake = Math.max(s.shake, 0.22);
    this.audio.playRocket();
    this.emitHud(true);
  }

  fireMissile() {
    const s = this.state;
    if (s.mslCD > 0 || s.ammoMsl <= 0 || s.over || this.paused) return;
    s.mslCD = 0.8;
    s.ammoMsl--;
    s.shotsFired++;

    const origin = new THREE.Vector3(0, -0.5, 1.0);
    this.player.body.localToWorld(origin);

    let target = s.lockTarget;
    if (!target || target.hp <= 0) {
      let bestDist = Infinity;
      this.enemies.forEach((e) => {
        const d = e.mesh.position.distanceTo(this.player.root.position);
        if (d < bestDist) {
          bestDist = d;
          target = e;
        }
      });
    }

    const tgtPos = target
      ? target.mesh.position.clone().add(new THREE.Vector3(0, target.aimOffsetY || 0.8, 0))
      : this.aimWorldPos.clone();
    const dir = tgtPos.sub(origin).normalize();

    const mesh = new THREE.Mesh(this.mats.shared.missileGeo, this.mats.shared.missileMat);
    mesh.position.copy(origin);
    mesh.quaternion.setFromUnitVectors(UP_VEC, dir);
    this.scene.add(mesh);

    this.projectiles.push({
      mesh,
      prevPos: origin.clone(),
      vel: dir.multiplyScalar(145), // Fast enough to catch supersonic jets!
      life: 5.5,
      dmg: 140,
      splashRadius: 20,
      isFriendly: true,
      grav: 0.12,
      smoke: true,
      homing: true,
      target,
      turnSpeed: 6.2,
      isHeavy: true,
    });

    s.shake = Math.max(s.shake, 0.34);
    this.pushComms(target ? `FOX TWO! Seeker missile chasing ${target.name}!` : 'FOX TWO! Seeker missile away!');
    this.audio.playMissile();
    this.emitHud(true);
  }

  deployFlares() {
    const s = this.state;
    if (s.flrCD > 0 || s.ammoFlr <= 0 || s.over || this.paused) return;
    s.flrCD = 0.9;
    s.ammoFlr = Math.max(0, s.ammoFlr - 2);
    this.pushComms('COUNTERMEASURES: Thermal flare burst deployed!');
    this.audio.playFlare();

    for (let i = 0; i < 8; i++) {
      const angle = Math.PI + (Math.random() - 0.5) * 1.6;
      const speed = 22 + Math.random() * 16;
      const fVel = new THREE.Vector3(Math.sin(angle) * speed, 3 + Math.random() * 6, Math.cos(angle) * speed);
      fVel.applyAxisAngle(UP_VEC, s.yaw);

      const fMesh = new THREE.Mesh(this.mats.shared.flareGeo, this.mats.shared.flareMat);
      fMesh.position.copy(this.player.root.position).add(new THREE.Vector3(0, 0.5, -1.5));
      this.scene.add(fMesh);
      this.flareDecoys.push({ mesh: fMesh, vel: fVel, life: 2.8 });
    }
    this.emitHud(true);
  }

  enemyShoot(e) {
    const o = e.mesh.position.clone();
    o.y += e.type === 'heli' || e.type === 'jet' ? 0.5 : e.type === 'boss' ? -1.8 : 1.7;

    let targetPos = this.player.root.position.clone();
    if (this.state.mode === 'carrier' && e.targetMode === 'carrier') {
      targetPos = this.world.carrierGroup.position.clone().add(new THREE.Vector3(0, 6, 0));
    } else if (e.type === 'jet' || e.type === 'boss') {
      // Smarter enemies lead the player slightly!
      const d = targetPos.distanceTo(o);
      targetPos.addScaledVector(this.state.vel, Math.min(0.6, d / 95) * 0.45);
    }

    const dir = new THREE.Vector3().subVectors(targetPos, o).normalize();
    const spread = e.type === 'boss' ? 0.05 : e.type === 'jet' ? 0.055 : 0.075;
    dir.x += (Math.random() - 0.5) * spread;
    dir.y += (Math.random() - 0.5) * spread * 0.7;
    dir.z += (Math.random() - 0.5) * spread;
    dir.normalize();

    if (e.type === 'sam' || (e.type === 'jet' && Math.random() < 0.28)) {
      const m = new THREE.Mesh(this.mats.shared.missileGeo, this.mats.shared.samMat);
      m.position.copy(o);
      m.quaternion.setFromUnitVectors(UP_VEC, dir);
      this.scene.add(m);
      this.projectiles.push({
        mesh: m,
        prevPos: o.clone(),
        vel: dir.multiplyScalar(e.type === 'jet' ? 62 : 54),
        life: 5.0,
        dmg: Math.max(8, Math.round(18 * this.diff.enemyDamageMult)),
        splashRadius: 0,
        isFriendly: false,
        grav: 0.2,
        smoke: true,
        isSAM: true,
        homing: true,
        turnSpeed: 2.35,
        divertedByFlare: false,
      });
    } else if (e.type === 'boss') {
      // Boss fires 3-round plasma spread in Phase 2!
      const spreads = e.phase2Triggered ? [-0.12, 0, 0.12] : [0];
      spreads.forEach((ang) => {
        const bDir = dir.clone().applyAxisAngle(UP_VEC, ang);
        const b = new THREE.Mesh(this.mats.shared.enemyShotGeo, this.mats.shared.bossPlasmaMat);
        b.scale.setScalar(1.6);
        b.position.copy(o);
        this.scene.add(b);
        this.projectiles.push({
          mesh: b,
          prevPos: o.clone(),
          vel: bDir.multiplyScalar(76),
          life: 4.0,
          dmg: Math.max(6, Math.round(12 * this.diff.enemyDamageMult)),
          splashRadius: 0,
          isFriendly: false,
          grav: 0.25,
          smoke: false,
        });
      });
    } else {
      const b = new THREE.Mesh(this.mats.shared.enemyShotGeo, this.mats.shared.enemyShotMat);
      b.position.copy(o);
      this.scene.add(b);
      const spd = e.type === 'jet' ? 80 : 48;
      const baseDmg = e.type === 'jet' ? 8 : 6;
      this.projectiles.push({
        mesh: b,
        prevPos: o.clone(),
        vel: dir.multiplyScalar(spd),
        life: 3.4,
        dmg: Math.max(4, Math.round(baseDmg * this.diff.enemyDamageMult)),
        splashRadius: 0,
        isFriendly: false,
        grav: 0.35,
        smoke: false,
      });
    }
  }

  destroyBuilding(b, hitPos) {
    if (!b.alive) return;
    b.alive = false;
    b.group.position.y = b.baseY - b.h * 0.78;
    const pts = Math.round(500 * this.diff.scoreMult);
    this.state.score += pts;
    this.state.bldKills++;
    this.addKillFeed('SKYSCRAPER COLLAPSED', pts);
    this.checkAchievements();
    this.pool.spawnExplosion(new THREE.Vector3(b.x, b.baseY + b.h * 0.35, b.z), 4.5, 0xff7722);
    this.audio.playExplosion(2.5);

    const cnt = Math.min(24, 12 + Math.floor(b.h / 4));
    for (let i = 0; i < cnt; i++) {
      const chunk = new THREE.Mesh(this.mats.shared.debrisGeo, this.mats.shared.debrisMat);
      chunk.scale.set(1 + Math.random() * 2.2, 1 + Math.random() * 2.2, 1 + Math.random() * 2.2);
      chunk.position.set(
        b.x + (Math.random() - 0.5) * b.halfW * 1.8,
        (hitPos ? hitPos.y : b.baseY + 14) + Math.random() * 14,
        b.z + (Math.random() - 0.5) * b.halfD * 1.8
      );
      this.scene.add(chunk);
      this.debrisChunks.push({
        mesh: chunk,
        vel: new THREE.Vector3((Math.random() - 0.5) * 30, 9 + Math.random() * 22, (Math.random() - 0.5) * 30),
        rot: new THREE.Vector3((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6),
        life: 5.5,
      });
    }
  }

  damageEnemy(e, idx, dmg, hitPos, isHeavy = false) {
    e.hp -= dmg;
    updateEnemyHealthBar(e);
    this.state.shotsHit++;

    // Leviathan Boss Phase 2 Overdrive below 50% HP!
    if (e.type === 'boss' && !e.phase2Triggered && e.hp > 0 && e.hp <= e.mhp * 0.5) {
      e.phase2Triggered = true;
      if (e.shieldMesh) e.shieldMesh.visible = true;
      this.showBanner('LEVIATHAN PHASE 2 // OVERDRIVE REINFORCEMENTS!', 'danger', 3200);
      this.pushComms('WARNING: Boss launched Phantom Jet & Wasp Drone reinforcements!');
      this.audio.playEmpBlast();
      this.spawnJetNearAnchor(e.mesh.position, this.diff.enemySpeedMult * 1.1);
      for (let k = 0; k < 3; k++) {
        this.spawnSwarmDroneNearPlayer(135, this.diff.enemySpeedMult);
      }
    }

    if (e.hp <= 0) {
      const isBoss = e.type === 'boss';
      const isPursuit = Boolean(e.isPursuitTarget);
      this.pool.spawnExplosion(e.mesh.position, isBoss ? 6.5 : isPursuit ? 3.8 : 2.5, isBoss ? 0xff44cc : 0xff6622);
      this.audio.playExplosion(isBoss ? 3.8 : isPursuit ? 2.4 : 1.7);
      this.triggerHitMarker(true);

      // Cinematic brief slow-mo pulse on Boss or Ace Pursuit Bandit takedown!
      if (isBoss || isPursuit) {
        this.state.slowMoTimer = 0.22;
        this.state.shake = Math.max(this.state.shake, 0.55);
      }

      const awardedPts = Math.round(e.pts * this.diff.scoreMult);
      this.state.score += awardedPts;
      this.state.kills++;
      this.state.streak++;
      this.state.streakTimer = 5.5;
      if (isBoss) this.state.bossesDestroyed++;
      if (e.type === 'jet') {
        this.unlockAchievement('Mach Hunter', 'Mach Hunter', 'Shoot down a fleeing Supersonic Phantom Jet');
      }

      this.addKillFeed(e.name, awardedPts);
      this.checkAchievements();

      // Kill Siphon reward: aggressive dogfighting restores Shield, Hull, Nitro & Rockets!
      this.state.playerShield = Math.min(this.state.maxPlayerShield, this.state.playerShield + 18);
      this.state.playerHP = Math.min(this.state.maxPlayerHP, this.state.playerHP + 10);
      this.state.nitro = Math.min(this.state.maxNitro, this.state.nitro + 25);
      this.state.ammoRkt = Math.min(this.state.maxAmmoRkt, this.state.ammoRkt + 2);

      if (e.type === 'convoy' || isBoss || isPursuit || Math.random() < 0.45) {
        this.spawnSupplyCrate(e.mesh.position);
      }

      if (this.state.lockTarget === e) {
        this.state.lockTarget = null;
      }

      disposeEnemy(e, this.scene);
      this.enemies.splice(idx, 1);
      return true;
    }

    this.pool.spawnExplosion(hitPos, isHeavy ? 2.0 : 0.75, 0xffaa33);
    if (isHeavy) this.audio.playExplosion(1.25);
    this.triggerHitMarker(false);
    return false;
  }

  damagePlayer(amount, { bypassInvuln = false } = {}) {
    const s = this.state;
    if (s.over || s.evadeTimer > 0 || s.spawnGraceTimer > 0) return;
    if (!bypassInvuln && s.hitInvulnTimer > 0) return;

    s.hitInvulnTimer = 0.42; // Fair post-hit i-frames so overlapping shots cannot insta-kill
    s.shieldRegenDelay = 3.6;

    let remaining = amount;
    const prevShield = s.playerShield;
    if (s.playerShield > 0) {
      const absorbed = Math.min(s.playerShield, remaining);
      s.playerShield -= absorbed;
      remaining -= absorbed;
      if (prevShield > 0 && s.playerShield <= 0) {
        this.pushComms('SHIELD DEPLETED! Evade for 3.5s to recharge energy shield!');
      }
    }

    if (remaining > 0) {
      s.playerHP = Math.max(0, s.playerHP - remaining);
      s.shake = Math.max(s.shake, 0.42);
      if (this.callbacks.onDamageFlash) this.callbacks.onDamageFlash();
    } else {
      // Shield absorbed full hit — lighter feedback shake
      s.shake = Math.max(s.shake, 0.18);
    }

    if (s.playerHP <= 0) {
      this.finishMission(false, `${this.aircraftSpec.name.toUpperCase()} SHOT DOWN`);
      this.pool.spawnExplosion(this.player.root.position, 5.5, 0xff3300);
      this.audio.playExplosion(3.8);
    }
    this.emitHud(true);
  }

  finishMission(victory, reason) {
    const s = this.state;
    if (s.over) return;
    s.over = true;
    s.victory = victory;
    this.mouseButtons.left = false;
    this.mouseButtons.right = false;

    if (document.pointerLockElement === this.renderer.domElement) {
      try {
        document.exitPointerLock();
      } catch {
        // Ignore
      }
    }

    this.showBanner(
      victory ? `MISSION ACCOMPLISHED // ${reason}` : `MISSION FAILED // ${reason}`,
      victory ? 'victory' : 'danger',
      4500
    );
    if (this.callbacks.onGameOver) {
      const accuracy = s.shotsFired > 0 ? Math.min(100, Math.round((s.shotsHit / s.shotsFired) * 100)) : 0;
      this.callbacks.onGameOver({
        victory,
        reason,
        mode: s.mode,
        aircraft: s.aircraft,
        difficulty: this.settings.difficulty,
        score: s.score,
        kills: s.kills,
        wave: s.wave,
        bldKills: s.bldKills,
        bossesDestroyed: s.bossesDestroyed,
        accuracy,
        achievements: Array.from(s.achievements),
      });
    }
  }

  // ==================== HIGH-SPEED AERIAL FLIGHT & CHASE PHYSICS ====================
  updateFlight(dt) {
    const s = this.state;
    const f = this.aircraftSpec.flight;
    const isArcade = this.settings.controlPreset !== 'classic';

    let fwdIn = 0;
    let strafeIn = 0;
    let yawIn = 0;
    let climbIn = 0;
    let wantsBoost = false;

    if (s.autoPlay) {
      const ai = computeAutoPilotActions({
        playerPos: this.player.root.position,
        playerYaw: s.yaw,
        state: s,
        aircraftSpec: this.aircraftSpec,
        enemies: this.enemies,
        projectiles: this.projectiles,
        supplyCrates: this.supplyCrates,
        buildings: this.world.buildings,
        camera: this.camera,
        elapsed: this.elapsed,
      });

      fwdIn = ai.fwdIn;
      strafeIn = ai.strafeIn;
      climbIn = ai.climbIn;
      yawIn = ai.yawIn;
      wantsBoost = ai.wantsBoost;
      s.aiStatus = ai.statusText;
      if (ai.targetEnemy) s.lockTarget = ai.targetEnemy;

      const retLerp = 1 - Math.exp(-9 * dt);
      this.reticleNdc.x += (ai.reticleNdcX - this.reticleNdc.x) * retLerp;
      this.reticleNdc.y += (ai.reticleNdcY - this.reticleNdc.y) * retLerp;

      if (ai.triggerEmp) this.triggerEmpShockwave();
      if (ai.triggerBarrelRoll) this.triggerBarrelRoll();
      if (ai.deployFlares) this.deployFlares();
      if (ai.fireGun) this.fireGun();
      if (ai.fireRockets) this.fireRockets();
      if (ai.fireMissile) this.fireMissile();
    } else {
      wantsBoost = Boolean(this.keys['ShiftLeft'] || this.keys['ShiftRight']);
    }

    const isBoosting = wantsBoost && s.nitro > 2;

    if (isBoosting) {
      if (!s.wasBoosting) {
        this.audio.playSonicBoom();
        this.pool.spawnExplosion(this.player.root.position, 1.7, 0x00eeff);
        s.shake = Math.max(s.shake, 0.25);
      }
      s.nitro = Math.max(0, s.nitro - 28 * dt);
    } else {
      s.nitro = Math.min(s.maxNitro, s.nitro + f.nitroRegen * dt);
    }
    s.wasBoosting = isBoosting;

    const boostMult = isBoosting ? f.boostMult : 1.0;

    if (!s.autoPlay) {
      if (isArcade) {
        fwdIn = (this.keys['KeyW'] || this.keys['ArrowUp'] ? 1 : 0) - (this.keys['KeyS'] || this.keys['ArrowDown'] ? 1 : 0);
        strafeIn = (this.keys['KeyD'] || this.keys['ArrowRight'] ? 1 : 0) - (this.keys['KeyA'] || this.keys['ArrowLeft'] ? 1 : 0);
        climbIn =
          (this.keys['KeyE'] || this.keys['PageUp'] ? 1 : 0) -
          (this.keys['KeyQ'] || this.keys['ControlLeft'] || this.keys['ControlRight'] || this.keys['PageDown'] ? 1 : 0);

        // In pursuit jets, gentle forward cruise throttle assist when boosting!
        if (isBoosting && fwdIn === 0) fwdIn = 1;

        // Vertical pitch-climb assistance when aiming high/low while flying forward fast!
        if (fwdIn > 0 && Math.abs(this.reticleNdc.y) > 0.16 && climbIn === 0) {
          climbIn = Math.sign(this.reticleNdc.y) * Math.min(0.85, Math.abs(this.reticleNdc.y));
        }

        if (!this.pointerLocked) {
          const deadzone = 0.12;
          const absX = Math.abs(this.reticleNdc.x);
          if (absX > deadzone) {
            const strength = ((absX - deadzone) / (1 - deadzone)) ** 1.3;
            yawIn -= Math.sign(this.reticleNdc.x) * strength * 2.55 * this.settings.mouseSensitivity;
          }
        }
      } else {
        climbIn = (this.keys['KeyW'] ? 1 : 0) - (this.keys['KeyS'] ? 1 : 0);
        yawIn = (this.keys['KeyA'] ? 2.4 : 0) - (this.keys['KeyD'] ? 2.4 : 0);
        fwdIn = (this.keys['ArrowUp'] ? 1 : 0) - (this.keys['ArrowDown'] ? 1 : 0);
        strafeIn = (this.keys['ArrowRight'] ? 1 : 0) - (this.keys['ArrowLeft'] ? 1 : 0);
        if (isBoosting && fwdIn === 0) fwdIn = 1;
      }
    }

    s.yaw += yawIn * dt;
    const fwd = new THREE.Vector3(Math.sin(s.yaw), 0, Math.cos(s.yaw));
    const right = new THREE.Vector3(-Math.cos(s.yaw), 0, Math.sin(s.yaw));

    // High-speed pursuit thrust!
    s.vel.addScaledVector(fwd, fwdIn * f.accel * boostMult * dt);
    s.vel.addScaledVector(right, strafeIn * f.strafe * boostMult * dt);

    if (climbIn !== 0) {
      s.vel.y += climbIn * f.climb * (isBoosting ? 1.35 : 1.0) * dt;
    } else if (this.settings.autoHover) {
      s.vel.y *= Math.exp(-4.8 * dt);
    } else {
      s.vel.y -= 3.2 * dt;
    }

    // Crisp aerodynamic drag allowing up to 400+ KM/H top boost speed!
    const hDrag = Math.exp(-1.12 * dt);
    s.vel.x *= hDrag;
    s.vel.z *= hDrag;
    if (climbIn !== 0 || !this.settings.autoHover) {
      s.vel.y *= Math.exp(-1.55 * dt);
    }

    // Move & soft world boundary banking
    this.player.root.position.addScaledVector(s.vel, dt);
    this.player.root.position.x = THREE.MathUtils.clamp(this.player.root.position.x, -WORLD_BOUND, WORLD_BOUND);
    this.player.root.position.z = THREE.MathUtils.clamp(this.player.root.position.z, -WORLD_BOUND, WORLD_BOUND);

    const surfaceY = getSurfaceHeightAt(this.player.root.position.x, this.player.root.position.z);
    const minGroundY = surfaceY + (s.gearAngle < 0.5 ? 1.45 : 0.9);
    if (this.player.root.position.y < minGroundY) {
      this.player.root.position.y = minGroundY;
      s.vel.y = Math.max(0, s.vel.y);
    }
    if (this.player.root.position.y > SKY_CEILING) {
      this.player.root.position.y = SKY_CEILING;
      s.vel.y = Math.min(0, s.vel.y);
    }

    // Smooth deflective skyscraper collision (prevents ghosting through towers while never trapping player)
    const pPos = this.player.root.position;
    for (let bIdx = 0; bIdx < this.world.buildings.length; bIdx++) {
      const b = this.world.buildings[bIdx];
      if (!b.alive) continue;
      if (pPos.y >= b.baseY + b.h + 2.2) continue;
      const dx = pPos.x - b.x;
      const dz = pPos.z - b.z;
      const padX = b.halfW + 3.2;
      const padZ = b.halfD + 3.2;
      if (Math.abs(dx) < padX && Math.abs(dz) < padZ) {
        const penX = padX - Math.abs(dx);
        const penZ = padZ - Math.abs(dz);
        if (penX < penZ) {
          pPos.x = b.x + Math.sign(dx || 1) * padX;
          s.vel.x = Math.sign(dx || 1) * Math.max(18, Math.abs(s.vel.x) * 0.6);
        } else {
          pPos.z = b.z + Math.sign(dz || 1) * padZ;
          s.vel.z = Math.sign(dz || 1) * Math.max(18, Math.abs(s.vel.z) * 0.6);
        }
        if (s.evadeTimer <= 0 && s.collisionCD <= 0) {
          s.collisionCD = 1.2;
          this.damagePlayer(10);
          this.pool.spawnExplosion(pPos, 1.2, 0xffaa33);
          this.pushComms('WARNING: Building hull graze! Pull up!');
        }
        break;
      }
    }

    const agl = this.player.root.position.y - surfaceY;
    if (agl > 9 && s.gearExt) s.gearExt = false;
    else if (agl < 4.5 && !s.gearExt) s.gearExt = true;

    // Aerial Boost Ring fly-through detection!
    for (let i = 0; i < this.world.boostRings.length; i++) {
      const ring = this.world.boostRings[i];
      if (ring.cooldown <= 0 && this.player.root.position.distanceTo(ring.mesh.position) < 14.5) {
        ring.cooldown = 6.0;
        s.nitro = Math.min(s.maxNitro, s.nitro + 48);
        s.vel.addScaledVector(fwd, 48);
        s.score += Math.round(150 * this.diff.scoreMult);
        this.pool.spawnExplosion(ring.mesh.position, 2.6, 0x00eeff);
        this.audio.playPickup();
        this.audio.playSonicBoom();
        this.pushComms('SKY RING BOOST! +48% NITRO & MACH SURGE!');
        this.emitHud(true);
      }
    }

    // Base Pad & Carrier Deck Repair Zone
    const overHelipad = Math.hypot(this.player.root.position.x, this.player.root.position.z) < 17 && agl < 15;
    const overCarrier =
      Math.abs(this.player.root.position.x - CARRIER_POS.x) < 19 &&
      Math.abs(this.player.root.position.z - CARRIER_POS.z) < 52 &&
      agl < 15;
    const inRepairZone = (overHelipad || overCarrier) && !s.over;
    s.repairing = inRepairZone;

    if (inRepairZone) {
      s.playerHP = Math.min(s.maxPlayerHP, s.playerHP + 28 * dt);
      s.playerShield = Math.min(s.maxPlayerShield, s.playerShield + 45 * dt);
      if (Math.random() < dt * 2.5) {
        s.ammoRkt = Math.min(s.maxAmmoRkt, s.ammoRkt + 3);
        s.ammoMsl = Math.min(s.maxAmmoMsl, s.ammoMsl + 1);
        s.ammoFlr = Math.min(s.maxAmmoFlr, s.ammoFlr + 2);
      }
    } else if (this.diff.autoRegen > 0 && !s.over && s.playerHP > 0 && s.playerHP < s.maxPlayerHP) {
      s.playerHP = Math.min(s.maxPlayerHP, s.playerHP + this.diff.autoRegen * dt);
    }

    // Rechargeable Tactical Energy Shield after avoiding hits for 3.6s!
    if (!s.over && s.shieldRegenDelay <= 0 && s.playerShield < s.maxPlayerShield) {
      s.playerShield = Math.min(s.maxPlayerShield, s.playerShield + 24 * dt);
    }

    // Attitude banking + full 360° Barrel Roll animation!
    this.player.root.rotation.y = s.yaw;
    const targetPitch = fwdIn * 0.24 - climbIn * 0.22;
    let targetRoll = strafeIn * 0.42 - yawIn * 0.18;

    if (s.evadeTimer > 0) {
      s.evadeTimer -= dt;
      const progress = 1 - Math.max(0, s.evadeTimer) / 0.48;
      this.player.body.rotation.z = s.evadeDir * progress * Math.PI * 2;
    } else {
      // Wrap smoothly back to [-PI, PI] after barrel roll
      if (Math.abs(this.player.body.rotation.z) > Math.PI) {
        this.player.body.rotation.z = 0;
      }
      this.player.body.rotation.z += (targetRoll - this.player.body.rotation.z) * (1 - Math.exp(-8 * dt));
    }
    this.player.body.rotation.x += (targetPitch - this.player.body.rotation.x) * (1 - Math.exp(-7 * dt));

    // Rotors, beacons, landing gear
    this.player.rotors.forEach((r) => {
      r.group.rotation.y += r.speed * (isBoosting ? 1.3 : 1.0) * dt;
    });
    if (this.player.tailRotorSpin) this.player.tailRotorSpin.rotation.x += 50 * dt;
    if (this.player.blurDisc) {
      this.player.blurDisc.material.opacity = Math.min(0.36, this.player.blurDisc.material.opacity + dt * 0.8);
    }
    this.player.tailBeacon.material.color.setRGB(Math.sin(this.elapsed * 12) > 0.8 ? 5 : 0.12, 0.04, 0.02);

    s.gearAngle += ((s.gearExt ? 0 : 1) - s.gearAngle) * Math.min(1, dt * 3.5);
    this.player.landingGear.forEach((g) => {
      g.pivot.rotation[g.axis] = g.baseRot + (g.retractRot - g.baseRot) * s.gearAngle;
    });

    // Afterburner glow, exhaust & Wingtip Contrails!
    const speed = s.vel.length();
    const speedRatio = speed / 55;
    const targetAbOpacity = isBoosting ? 0.92 : speed > 22 ? 0.35 : 0.08;
    this.mats.afterburnerMat.opacity += (targetAbOpacity - this.mats.afterburnerMat.opacity) * Math.min(1, dt * 10);
    this.mats.plasmaBurnerMat.opacity += (targetAbOpacity - this.mats.plasmaBurnerMat.opacity) * Math.min(1, dt * 10);

    if (isBoosting && speed > 12) {
      const exhaustColor = this.aircraftSpec.id === 'phantom' ? 0x66ccff : 0xff7722;
      for (let side = -1; side <= 1; side += 2) {
        const tp = new THREE.Vector3(side * 0.95, 0.55, -3.6);
        this.player.body.localToWorld(tp);
        this.pool.spawnParticle(tp, new THREE.Vector3(0, 0.4, 0), exhaustColor, 1.05, 0.25, 0);
      }
    }

    // Crisp white-cyan wingtip vapor contrails at high speed!
    if (speed > 34 && Math.random() < 0.72) {
      this.player.wingtips.forEach((tipLocal) => {
        const tipWorld = tipLocal.clone();
        this.player.body.localToWorld(tipWorld);
        this.pool.spawnSmoke(tipWorld, isBoosting ? 0x88eeff : 0xd0e6ff);
      });
    }

    // Muzzle flash & cooling gun heat
    if (s.muzzleTimer > 0) {
      s.muzzleTimer -= dt;
      this.mats.shared.muzzleFlashMat.opacity = 0.95;
      this.player.barrelCluster.rotation.z += dt * 42;
    } else {
      this.mats.shared.muzzleFlashMat.opacity = 0;
    }

    const coolRate = s.gunOverheated ? 46 : 38;
    if (s.gunHeat > 0) {
      s.gunHeat = Math.max(0, s.gunHeat - coolRate * dt);
      if (s.gunOverheated && s.gunHeat <= 20) {
        s.gunOverheated = false;
      }
    }

    // Thrilling dynamic FOV warp at Mach speeds!
    const targetFov = this.baseFov + Math.min(14, speedRatio * 7.5) + (isBoosting ? 8.5 : 0);
    if (Math.abs(this.camera.fov - targetFov) > 0.04) {
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 6);
      this.camera.updateProjectionMatrix();
    }

    this.updateSpeedLines(dt, speedRatio, isBoosting);
    this.audio.updateEngineAudio(speedRatio, isBoosting);
  }

  updateCameraAndAim(dt) {
    const s = this.state;
    const fwd = new THREE.Vector3(Math.sin(s.yaw), 0, Math.cos(s.yaw));
    const right = new THREE.Vector3(-Math.cos(s.yaw), 0, Math.sin(s.yaw));

    if (s.camMode === 'chase') {
      const pullBack = 18.0 + Math.min(5.5, s.vel.length() * 0.06);
      const desiredPos = this.player.root.position
        .clone()
        .addScaledVector(fwd, -pullBack)
        .add(new THREE.Vector3(0, 6.4, 0))
        .addScaledVector(right, this.reticleNdc.x * 4.2);
      desiredPos.y += -this.reticleNdc.y * 2.5;

      const springK = 10.5;
      const damping = 6.2;
      const force = this._tmpVec1.subVectors(desiredPos, this.camPos).multiplyScalar(springK);
      this.camVel.addScaledVector(force, dt);
      this.camVel.multiplyScalar(Math.max(0, 1 - damping * dt));
      this.camPos.addScaledVector(this.camVel, dt);

      const camGround = getSurfaceHeightAt(this.camPos.x, this.camPos.z) + 2.4;
      if (this.camPos.y < camGround) this.camPos.y = camGround;
      this.camera.position.copy(this.camPos);

      const desiredLook = this.player.root.position
        .clone()
        .addScaledVector(fwd, 28)
        .add(new THREE.Vector3(0, 1.4, 0))
        .addScaledVector(right, this.reticleNdc.x * 11);
      desiredLook.y += this.reticleNdc.y * 9.5;

      this.camLookTarget.lerp(desiredLook, 1 - Math.exp(-11 * dt));
      this.camera.lookAt(this.camLookTarget);
    } else if (s.camMode === 'cockpit') {
      const cockpitPos = new THREE.Vector3(0, 1.15, 2.5);
      this.player.body.localToWorld(cockpitPos);
      this.camera.position.copy(cockpitPos);
      const lookTarget = cockpitPos
        .clone()
        .addScaledVector(fwd, 55)
        .addScaledVector(right, this.reticleNdc.x * 19);
      lookTarget.y += this.reticleNdc.y * 15;
      this.camera.lookAt(lookTarget);
    } else {
      this.orbitControls.target.copy(this.player.root.position);
      this.orbitControls.update();
    }

    if (s.shake > 0) {
      this.camera.position.x += (Math.random() - 0.5) * s.shake;
      this.camera.position.y += (Math.random() - 0.5) * s.shake;
      s.shake *= Math.exp(-9 * dt);
      if (s.shake < 0.008) s.shake = 0;
    }

    const rayX = this.pointerLocked ? 0 : this.reticleNdc.x;
    const rayY = this.pointerLocked ? 0 : this.reticleNdc.y;
    this.raycaster.setFromCamera({ x: rayX, y: rayY }, this.camera);
    const rayOrigin = this.raycaster.ray.origin;
    const rayDir = this.raycaster.ray.direction;

    let bestTarget = null;
    let bestScore = Infinity;
    let hoveredEnemy = false;

    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      const ePos = this._tmpVec1.copy(e.mesh.position);
      ePos.y += e.aimOffsetY || 0.8;
      const toE = this._tmpVec2.subVectors(ePos, rayOrigin);
      const along = toE.dot(rayDir);
      if (along < 6 || along > 560) continue;

      const closestOnRay = this._tmpVec3.copy(rayOrigin).addScaledVector(rayDir, along);
      const perpDist = closestOnRay.distanceTo(ePos);
      const angularErr = perpDist / along;
      const maxAngle = THREE.MathUtils.degToRad(this.settings.aimAssist ? this.diff.aimAssistRadius + 8 : 13);

      if (angularErr < maxAngle) {
        const pursuitBias = e.isPursuitTarget ? 0.65 : 1.0;
        const metric = (angularErr * 150 + along * 0.08) * pursuitBias;
        if (metric < bestScore) {
          bestScore = metric;
          bestTarget = e;
        }
        if (perpDist < e.hitRadius * 1.65) hoveredEnemy = true;
      }
    }

    // Priority fallback: lock nearest Pursuit Target or nearest enemy
    if (!bestTarget && this.enemies.length > 0) {
      let minDist = 360;
      const pursuitFirst = this.enemies.filter((e) => e.isPursuitTarget);
      const pool = pursuitFirst.length > 0 ? pursuitFirst : this.enemies;
      for (let i = 0; i < pool.length; i++) {
        const d = pool[i].mesh.position.distanceTo(this.player.root.position);
        if (d < minDist) {
          minDist = d;
          bestTarget = pool[i];
        }
      }
    }

    s.lockTarget = bestTarget;
    if (bestTarget && bestTarget.id !== s.lastLockId) {
      s.lastLockId = bestTarget.id;
      this.audio.playLockTone();
    } else if (!bestTarget) {
      s.lastLockId = null;
    }

    if (rayDir.y < -0.02) {
      const tGround = Math.min(340, Math.max(20, -rayOrigin.y / rayDir.y));
      this.aimWorldPos.copy(rayOrigin).addScaledVector(rayDir, tGround);
    } else {
      this.aimWorldPos.copy(rayOrigin).addScaledVector(rayDir, 220);
    }

    // Orient chin turret & spotlight
    const turretTarget = this.getSmartAimPoint(this.player.root.position, this.aircraftSpec.flight.gunSpeed, true);
    const localAim = this.player.body.worldToLocal(turretTarget.clone());
    const targetTurretYaw = Math.max(-1.1, Math.min(1.1, Math.atan2(localAim.x, Math.max(0.5, localAim.z))));
    const targetTurretPitch = Math.max(
      -0.65,
      Math.min(0.45, Math.atan2(-localAim.y, Math.max(0.5, Math.hypot(localAim.x, localAim.z))))
    );

    this.player.chinGimbal.rotation.y += (targetTurretYaw - this.player.chinGimbal.rotation.y) * (1 - Math.exp(-15 * dt));
    this.player.gunPitchGroup.rotation.x += (targetTurretPitch - this.player.gunPitchGroup.rotation.x) * (1 - Math.exp(-15 * dt));
    this.player.flirPod.rotation.y = this.player.chinGimbal.rotation.y;
    this.player.flirPod.rotation.x = this.player.gunPitchGroup.rotation.x;
    if (this.player.spotTarget) this.player.spotTarget.position.copy(turretTarget);

    // Push smooth 60fps overlay data (Reticle + Lock Bracket + Predictive Lead Pip + Off-Screen Chase Arrow!)
    if (this.callbacks.onFrameOverlay) {
      const w = this.container.clientWidth || window.innerWidth;
      const h = this.container.clientHeight || window.innerHeight;
      const reticleX = (rayX * 0.5 + 0.5) * w;
      const reticleY = (-rayY * 0.5 + 0.5) * h;

      let lock = null;
      let lead = null;
      let chaseArrow = null;

      if (bestTarget && bestTarget.hp > 0) {
        const tgtWorld = bestTarget.mesh.position.clone();
        tgtWorld.y += bestTarget.aimOffsetY || 0.8;
        const dist = Math.round(tgtWorld.distanceTo(this.player.root.position));
        const proj = tgtWorld.clone().project(this.camera);
        const onScreen = proj.z < 1 && Math.abs(proj.x) <= 0.98 && Math.abs(proj.y) <= 0.98;

        if (onScreen) {
          lock = {
            x: (proj.x * 0.5 + 0.5) * w,
            y: (-proj.y * 0.5 + 0.5) * h,
            name: bestTarget.name,
            dist,
            hpPct: Math.max(0, Math.round((bestTarget.hp / bestTarget.mhp) * 100)),
            isPursuit: Boolean(bestTarget.isPursuitTarget),
          };

          // Predictive Lead Pip for fast aerial targets!
          if (bestTarget.vel && bestTarget.vel.length() > 14) {
            const travelT = Math.min(1.1, dist / Math.max(100, this.aircraftSpec.flight.gunSpeed));
            const leadWorld = tgtWorld.clone().addScaledVector(bestTarget.vel, travelT);
            const leadProj = leadWorld.project(this.camera);
            if (leadProj.z < 1 && Math.abs(leadProj.x) <= 1.0 && Math.abs(leadProj.y) <= 1.0) {
              lead = {
                x: (leadProj.x * 0.5 + 0.5) * w,
                y: (-leadProj.y * 0.5 + 0.5) * h,
              };
            }
          }
        } else {
          // Off-Screen Directional Chase Arrow pointing right toward the bandit!
          let sx = proj.x;
          let sy = proj.y;
          if (proj.z > 1) {
            sx = -sx;
            sy = -sy;
          }
          const angle = Math.atan2(-sy, sx);
          const radius = Math.min(w, h) * 0.34;
          chaseArrow = {
            x: w / 2 + Math.cos(angle) * radius,
            y: h / 2 + Math.sin(angle) * radius,
            angleDeg: (angle * 180) / Math.PI + 90,
            dist,
            isPursuit: Boolean(bestTarget.isPursuitTarget),
          };
        }
      }

      this.callbacks.onFrameOverlay({
        reticleX,
        reticleY,
        hoveredEnemy,
        lock,
        lead,
        chaseArrow,
      });
    }
  }

  // ==================== AGGRESSIVE CHASE & DOGFIGHT AI ====================
  updateEnemies(dt) {
    const s = this.state;

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.stunTimer > 0) {
        e.stunTimer -= dt;
        e.mesh.rotation.z += dt * 4;
        continue;
      }

      const goalPos =
        s.mode === 'carrier' && e.targetMode === 'carrier'
          ? this.world.carrierGroup.position
          : this.player.root.position;

      const toTarget = this._tmpVec1.subVectors(goalPos, e.mesh.position);
      const dist = toTarget.length();
      if (dist > 0.01) toTarget.divideScalar(dist);

      if (e.type === 'jet') {
        // SUPERSONIC SU-57 PHANTOM JET: High-speed aerial weaving & chasing!
        e.maneuverTimer -= dt;
        if (e.maneuverTimer <= 0 || e.mesh.position.distanceTo(e.waypoint) < 42) {
          e.maneuverTimer = e.isPursuitTarget ? 3.0 + Math.random() * 2.2 : 2.6 + Math.random() * 2.0;

          if (e.isPursuitTarget) {
            // Flee dynamically away from player, curving back over the skyline if approaching boundary!
            const nearEdge = Math.abs(e.mesh.position.x) > 420 || Math.abs(e.mesh.position.z) > 420;
            if (nearEdge) {
              const inward = this._tmpVec2.set(-e.mesh.position.x, 0, -e.mesh.position.z).normalize();
              inward.applyAxisAngle(UP_VEC, (Math.random() - 0.5) * 1.1);
              e.waypoint.set(
                THREE.MathUtils.clamp(e.mesh.position.x + inward.x * 340, -480, 480),
                52 + Math.random() * 115,
                THREE.MathUtils.clamp(e.mesh.position.z + inward.z * 340, -480, 480)
              );
            } else {
              const away = this._tmpVec2.subVectors(e.mesh.position, this.player.root.position).normalize();
              const weaveAngle = (Math.random() - 0.5) * 1.35;
              away.applyAxisAngle(UP_VEC, weaveAngle);
              e.waypoint.set(
                THREE.MathUtils.clamp(e.mesh.position.x + away.x * 280, -520, 520),
                44 + Math.random() * 125,
                THREE.MathUtils.clamp(e.mesh.position.z + away.z * 280, -520, 520)
              );
            }
          } else {
            // Aggressive swooping dogfight passes!
            const offsetAng = Math.random() * Math.PI * 2;
            e.waypoint.set(
              THREE.MathUtils.clamp(goalPos.x + Math.cos(offsetAng) * (90 + Math.random() * 150), -560, 560),
              Math.max(38, Math.min(175, goalPos.y + (Math.random() - 0.4) * 70)),
              THREE.MathUtils.clamp(goalPos.z + Math.sin(offsetAng) * (90 + Math.random() * 150), -560, 560)
            );
          }
        }

        const desiredDir = this._tmpVec2.subVectors(e.waypoint, e.mesh.position).normalize();
        const desiredVel = desiredDir.multiplyScalar(e.spd);
        e.vel.lerp(desiredVel, Math.min(1, dt * 1.9));
        e.mesh.position.addScaledVector(e.vel, dt);

        // Keep jet safely above ground
        const minJetY = getSurfaceHeightAt(e.mesh.position.x, e.mesh.position.z) + 22;
        if (e.mesh.position.y < minJetY) e.mesh.position.y = minJetY;

        // Bank & orient along flight vector!
        const lookAtPt = this._tmpVec3.copy(e.mesh.position).add(e.vel);
        e.mesh.lookAt(lookAtPt);

        // Contrail ribbon puffs behind speeding jets
        if (Math.random() < 0.5) {
          this.pool.spawnSmoke(e.mesh.position, e.isPursuitTarget ? 0xff9944 : 0xff5566);
        }

        // Supersonic flyby whoosh when streaking near player!
        if (e.flybyCD > 0) e.flybyCD -= dt;
        if (dist < 42 && e.flybyCD <= 0) {
          e.flybyCD = 4.5;
          this.audio.playJetFlyby();
        }
      } else if (e.type === 'drone') {
        // WASP KAMIKAZE DRONE: Chases you relentlessly & detonates on impact!
        const desiredVel = toTarget.clone().multiplyScalar(e.spd);
        e.vel.lerp(desiredVel, Math.min(1, dt * 3.8));
        e.mesh.position.addScaledVector(e.vel, dt);
        e.mesh.lookAt(goalPos);
        e.mesh.rotation.z += dt * 7;

        if (Math.random() < 0.35) {
          this.pool.spawnParticle(e.mesh.position, new THREE.Vector3(), 0xff2244, 0.55, 0.25, 0);
        }

        if (!s.over && dist < 5.4) {
          this.damagePlayer(Math.max(10, Math.round(18 * this.diff.enemyDamageMult)));
          this.pool.spawnExplosion(e.mesh.position, 2.6, 0xff2244);
          this.audio.playExplosion(1.7);
          this.pushComms('ALERT: Kamikaze Wasp Drone intercepted near shield!');
          disposeEnemy(e, this.scene);
          this.enemies.splice(i, 1);
          continue;
        }
      } else if (e.type === 'tank' || e.type === 'convoy') {
        e.moveTimer -= dt;
        if (e.moveTimer <= 0) {
          e.dir = Math.atan2(toTarget.x, toTarget.z) + (Math.random() - 0.5) * 1.1;
          e.moveTimer = 2.4 + Math.random() * 2.8;
        }
        if (dist > 34) {
          const nextX = e.mesh.position.x + Math.sin(e.dir) * e.spd * dt;
          const nextZ = e.mesh.position.z + Math.cos(e.dir) * e.spd * dt;
          if (!(nextX > 158 && nextZ > 158)) {
            e.mesh.position.x = THREE.MathUtils.clamp(nextX, -580, 580);
            e.mesh.position.z = THREE.MathUtils.clamp(nextZ, -580, 580);
          } else {
            e.dir += Math.PI * 0.7;
          }
        }
        e.mesh.position.y = getTerrainHeight(e.mesh.position.x, e.mesh.position.z);
        e.mesh.rotation.y = e.dir;
        if (e.turretGroup) e.turretGroup.rotation.y = Math.atan2(toTarget.x, toTarget.z) - e.dir;
      } else if (e.type === 'sam') {
        e.radarPod.rotation.y += 3.2 * dt;
      } else if (e.type === 'heli') {
        e.orbitAngle += dt * 0.58;
        const targetX = goalPos.x + Math.cos(e.orbitAngle) * e.orbitRadius;
        const targetZ = goalPos.z + Math.sin(e.orbitAngle) * e.orbitRadius;
        const targetY = Math.max(26, Math.min(130, goalPos.y + Math.sin(e.orbitAngle * 1.5) * 18));
        const vx = (targetX - e.mesh.position.x) * 1.4;
        const vy = (targetY - e.mesh.position.y) * 1.0;
        const vz = (targetZ - e.mesh.position.z) * 1.4;
        e.vel.set(vx, vy, vz);
        e.mesh.position.addScaledVector(e.vel, dt);
        e.mesh.rotation.y = Math.atan2(goalPos.x - e.mesh.position.x, goalPos.z - e.mesh.position.z);
        if (e.rotor) e.rotor.rotation.y += 34 * dt;
      } else if (e.type === 'boss') {
        e.rotors.forEach((r) => {
          r.rotation.y += 26 * dt;
        });
        if (e.shieldMesh && e.phase2Triggered) {
          e.shieldMesh.rotation.y += dt * 1.2;
        }
        if (dist > 65) {
          e.vel.set(toTarget.x * e.spd, 0, toTarget.z * e.spd);
          e.mesh.position.addScaledVector(e.vel, dt);
        }
        e.mesh.position.y = 62 + Math.sin(this.elapsed * 0.85) * 4.5;
        e.mesh.rotation.y += (e.phase2Triggered ? 0.28 : 0.16) * dt;
      }

      if (!s.over && e.type !== 'drone') {
        e.shootCD -= dt;
        const maxEngageRange = e.type === 'jet' || e.type === 'sam' || e.type === 'boss' ? 280 : 195;
        if (e.shootCD <= 0 && dist < maxEngageRange) {
          this.enemyShoot(e);
          const baseCD =
            e.type === 'boss'
              ? e.phase2Triggered
                ? 0.65
                : 0.95
              : e.type === 'sam'
                ? 3.8
                : e.type === 'jet'
                  ? 1.55
                  : 1.9;
          e.shootCD = baseCD * this.diff.enemyFireRateMult * (0.85 + Math.random() * 0.3);
        }
      }
    }

    // Active homing missile threat check + RWR alarm beep
    let activeSamThreat = false;
    for (let i = 0; i < this.projectiles.length; i++) {
      if (this.projectiles[i].isSAM && !this.projectiles[i].divertedByFlare) {
        activeSamThreat = true;
        break;
      }
    }
    s.samWarning = activeSamThreat;

    if (activeSamThreat && !s.over) {
      s.rwrBeepTimer -= dt;
      if (s.rwrBeepTimer <= 0) {
        s.rwrBeepTimer = 0.68;
        this.audio.playRwrWarning();
      }
    }

    if (!s.over && s.playerHP > 0 && s.playerHP / s.maxPlayerHP < 0.3) {
      s.lowHpBeepTimer -= dt;
      if (s.lowHpBeepTimer <= 0) {
        s.lowHpBeepTimer = 1.35;
        this.audio.playLowHpAlarm();
      }
    }
  }

  updateProjectiles(dt) {
    const s = this.state;

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.prevPos.copy(p.mesh.position);

      if (p.homing) {
        let targetPos = null;
        if (p.isSAM) {
          targetPos = this.player.root.position.clone();
          for (let f = 0; f < this.flareDecoys.length; f++) {
            const fl = this.flareDecoys[f];
            if (p.mesh.position.distanceTo(fl.mesh.position) < 62) {
              targetPos = fl.mesh.position.clone();
              if (!p.divertedByFlare) {
                p.divertedByFlare = true;
                this.unlockAchievement('Flare Master', 'Flare Master', 'Deflect an incoming homing missile with thermal flares');
                this.pushComms('DEFENSE: Homing missile spoofed by flares!');
              }
              break;
            }
          }
        } else if (p.target && p.target.hp > 0) {
          targetPos = p.target.mesh.position.clone();
          targetPos.y += p.target.aimOffsetY || 0.8;
        }

        if (targetPos) {
          const toTarget = this._tmpVec1.subVectors(targetPos, p.mesh.position).normalize();
          const speed = p.vel.length();
          p.vel.lerp(toTarget.multiplyScalar(speed), Math.min(1, dt * (p.turnSpeed || 3.5)));
          p.mesh.quaternion.setFromUnitVectors(UP_VEC, this._tmpVec2.copy(p.vel).normalize());
        }
      }

      p.vel.y -= p.grav * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.life -= dt;

      if (p.smoke && Math.random() < 0.55) {
        this.pool.spawnSmoke(p.mesh.position, s.flir ? 0x00ff66 : 0xc0d2e6);
      }

      let hit = false;
      const currPos = p.mesh.position;

      if (p.isFriendly) {
        for (let j = this.enemies.length - 1; j >= 0; j--) {
          const e = this.enemies[j];
          const center = this._tmpVec1.copy(e.mesh.position);
          center.y += e.aimOffsetY || 0.8;
          const rSq = e.hitRadius * e.hitRadius;

          if (distPointToSegmentSq(center, p.prevPos, currPos) < rSq) {
            this.damageEnemy(e, j, p.dmg, currPos, p.isHeavy);
            hit = true;
            break;
          }
        }

        if (!hit && p.isHeavy) {
          for (let bIdx = 0; bIdx < this.world.buildings.length; bIdx++) {
            const b = this.world.buildings[bIdx];
            if (!b.alive) continue;
            if (
              Math.abs(currPos.x - b.x) < b.halfW &&
              Math.abs(currPos.z - b.z) < b.halfD &&
              currPos.y < b.baseY + b.h &&
              currPos.y > b.baseY
            ) {
              b.hp -= p.dmg;
              this.pool.spawnExplosion(currPos, 2.0, 0xff8822);
              this.audio.playExplosion(1.3);
              if (b.hp <= 0) this.destroyBuilding(b, currPos);
              hit = true;
              break;
            }
          }
        }

        const groundY = getSurfaceHeightAt(currPos.x, currPos.z);
        if (!hit && currPos.y <= groundY) {
          hit = true;
          if (p.isHeavy) {
            this.pool.spawnExplosion(currPos, 2.2, 0xff7722);
            this.audio.playExplosion(1.35);
          }
        }

        if (hit && p.splashRadius > 0) {
          for (let j = this.enemies.length - 1; j >= 0; j--) {
            const e = this.enemies[j];
            const dist = e.mesh.position.distanceTo(currPos);
            if (dist < p.splashRadius && dist > 0.5) {
              const falloff = 1 - dist / p.splashRadius;
              const splashDmg = Math.round(p.dmg * 0.65 * falloff);
              if (splashDmg >= 4) {
                this.damageEnemy(e, j, splashDmg, e.mesh.position, false);
              }
            }
          }
        }
      } else {
        if (!s.over && distPointToSegmentSq(this.player.root.position, p.prevPos, currPos) < 7.5) {
          this.damagePlayer(p.dmg);
          this.pool.spawnExplosion(currPos, 1.4, 0xff2222);
          this.audio.playExplosion(1.15);
          hit = true;
        }
        if (
          !hit &&
          s.mode === 'carrier' &&
          !s.over &&
          currPos.distanceTo(this.world.carrierGroup.position) < 25
        ) {
          s.carrierHP = Math.max(0, s.carrierHP - p.dmg * 0.65);
          this.pool.spawnExplosion(currPos, 2.2, 0xff8800);
          hit = true;
          if (s.carrierHP <= 0) {
            this.finishMission(false, 'CVN-78 CARRIER SUNK');
          }
        }
      }

      if (hit || p.life <= 0 || currPos.y < -6) {
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
      }
    }
  }

  updateCratesFlaresDebris(dt) {
    const s = this.state;

    // Expanding EMP Shockwave Dome VFX
    if (this.empVisual.active) {
      this.empVisual.life -= dt;
      const pct = 1 - Math.max(0, this.empVisual.life) / this.empVisual.maxLife;
      this.empDome.position.copy(this.player.root.position);
      this.empDome.scale.setScalar(4 + pct * 95);
      this.empDome.rotation.y += dt * 3;
      this.mats.shared.empDomeMat.opacity = Math.max(0, (1 - pct) * 0.85);
      if (this.empVisual.life <= 0) {
        this.empVisual.active = false;
        this.empDome.visible = false;
      }
    }

    for (let i = this.rocketQueue.length - 1; i >= 0; i--) {
      const rq = this.rocketQueue[i];
      rq.delay -= dt;
      if (rq.delay <= 0) {
        this.launchSingleRocket(rq.side);
        this.rocketQueue.splice(i, 1);
      }
    }

    // Floating Repair & Nitro Supply Orbs (large magnetic pull so easy to grab at Mach speeds!)
    for (let i = this.supplyCrates.length - 1; i >= 0; i--) {
      const c = this.supplyCrates[i];
      c.life -= dt;
      c.box.rotation.y += dt * 2.4;
      c.box.rotation.x += dt * 1.0;
      c.group.position.y = c.baseY + Math.sin(this.elapsed * 3.2 + i) * 1.1;

      const dist = c.group.position.distanceTo(this.player.root.position);
      if (dist < 46 && !s.over) {
        c.group.position.lerp(this.player.root.position, Math.min(1, dt * 9));
      }
      if (dist < 9.5 && !s.over) {
        s.playerHP = Math.min(s.maxPlayerHP, s.playerHP + 45);
        s.playerShield = s.maxPlayerShield;
        s.nitro = s.maxNitro;
        s.ammoRkt = Math.min(s.maxAmmoRkt, s.ammoRkt + 18);
        s.ammoMsl = Math.min(s.maxAmmoMsl, s.ammoMsl + 3);
        s.ammoFlr = Math.min(s.maxAmmoFlr, s.ammoFlr + 4);
        this.audio.playPickup();
        this.pushComms('SUPPLY ORB: +45 HULL, FULL SHIELD, NITRO & ORDNANCE!');
        this.scene.remove(c.group);
        this.supplyCrates.splice(i, 1);
        this.emitHud(true);
        continue;
      }

      if (c.life <= 0) {
        this.scene.remove(c.group);
        this.supplyCrates.splice(i, 1);
      }
    }

    for (let i = this.flareDecoys.length - 1; i >= 0; i--) {
      const f = this.flareDecoys[i];
      f.vel.y -= 8.5 * dt;
      f.mesh.position.addScaledVector(f.vel, dt);
      f.life -= dt;
      if (Math.random() < 0.35) this.pool.spawnSmoke(f.mesh.position, 0xffeeaa);
      if (f.life <= 0 || f.mesh.position.y < -1) {
        this.scene.remove(f.mesh);
        this.flareDecoys.splice(i, 1);
      }
    }

    for (let i = this.debrisChunks.length - 1; i >= 0; i--) {
      const c = this.debrisChunks[i];
      c.vel.y -= 22 * dt;
      c.mesh.position.addScaledVector(c.vel, dt);
      c.mesh.rotation.x += c.rot.x * dt;
      c.mesh.rotation.y += c.rot.y * dt;
      c.mesh.rotation.z += c.rot.z * dt;
      c.life -= dt;
      const gy = getTerrainHeight(c.mesh.position.x, c.mesh.position.z);
      if (c.mesh.position.y < gy) {
        c.mesh.position.y = gy;
        c.vel.y *= -0.35;
        c.vel.x *= 0.65;
        c.vel.z *= 0.65;
      }
      if (c.life <= 0) {
        this.scene.remove(c.mesh);
        this.debrisChunks.splice(i, 1);
      }
    }
  }

  updateWaveProgression(dt) {
    const s = this.state;
    if (s.over) return;

    if (s.mode === 'freeroam') {
      if (this.enemies.length < 6) {
        this.spawnJetNearPlayer(200, this.diff.enemySpeedMult);
        this.spawnAirEnemy('heli', null, 'player', this.diff.enemySpeedMult);
      }
      return;
    }

    if (s.mode === 'pursuit') {
      const pursuitRemaining = this.enemies.filter((e) => e.isPursuitTarget).length;
      s.pursuitTargetsLeft = pursuitRemaining;

      if (pursuitRemaining > 0) {
        s.pursuitTimer = Math.max(0, s.pursuitTimer - dt);
        if (s.pursuitTimer <= 0) {
          this.finishMission(false, 'BANDITS ESCAPED THE INTERCEPT ZONE');
          return;
        }
      } else {
        // All fleeing Ace Bandits intercepted!
        if (!s.waveClearAnnounced) {
          s.waveClearAnnounced = true;
          const timeBonus = Math.round(s.pursuitTimer * 25 * this.diff.scoreMult);
          s.score += timeBonus;
          this.unlockAchievement('Pursuit Ace', 'Pursuit Ace', 'Clear a Sky Pursuit Intercept stage');
          this.showBanner(`PURSUIT STAGE ${s.wave} CLEARED! +${timeBonus} TIME BONUS`, 'victory', 2800);
          this.pushComms('INTERCEPT SUCCESS! Next high-speed bandit squadron entering radar!');
        }
        s.waveTimer += dt;
        if (s.waveTimer >= 3.8) {
          // Clear leftover escorts before next pursuit stage
          this.enemies.forEach((e) => disposeEnemy(e, this.scene));
          this.enemies.length = 0;

          s.wave++;
          s.waveTimer = 0;
          s.playerHP = Math.min(s.maxPlayerHP, s.playerHP + Math.round(s.maxPlayerHP * 0.4));
          s.playerShield = s.maxPlayerShield;
          s.ammoRkt = Math.min(s.maxAmmoRkt, s.ammoRkt + 22);
          s.ammoMsl = Math.min(s.maxAmmoMsl, s.ammoMsl + 5);
          s.ammoFlr = Math.min(s.maxAmmoFlr, s.ammoFlr + 6);
          s.nitro = s.maxNitro;
          this.spawnWave();
          this.emitHud(true);
        }
      }
      return;
    }

    if (this.enemies.length === 0) {
      if (s.mode === 'boss') {
        this.finishMission(true, 'LEVIATHAN SKY FORTRESS OBLITERATED SOLO');
        return;
      }

      if (!s.waveClearAnnounced) {
        s.waveClearAnnounced = true;
        this.showBanner(`WAVE ${s.wave} CLEARED // REARMING`, 'victory', 2500);
        this.pushComms('COMMAND: Wave eliminated! Partial hull patch & ordnance restocked.');
      }

      s.waveTimer += dt;
      if (s.waveTimer >= 4.0) {
        s.wave++;
        s.waveTimer = 0;
        s.playerHP = Math.min(s.maxPlayerHP, s.playerHP + Math.round(s.maxPlayerHP * 0.35));
        s.playerShield = s.maxPlayerShield;
        s.carrierHP = Math.min(s.maxCarrierHP, s.carrierHP + 60);
        s.ammoRkt = Math.min(s.maxAmmoRkt, s.ammoRkt + 20);
        s.ammoMsl = Math.min(s.maxAmmoMsl, s.ammoMsl + 4);
        s.ammoFlr = Math.min(s.maxAmmoFlr, s.ammoFlr + 6);
        this.checkAchievements();
        this.spawnWave();
        this.emitHud(true);
      }
    }
  }

  drawRadar() {
    if (!this.radarCanvas) return;
    const ctx = this.radarCanvas.getContext('2d');
    if (!ctx) return;

    const w = this.radarCanvas.width;
    const h = this.radarCanvas.height;
    const cx = w / 2;
    const cy = h / 2;
    const maxR = cx - 8;
    const scale = 0.2; // Expanded radar coverage for high-speed chasing!

    ctx.clearRect(0, 0, w, h);

    const cosY = Math.cos(this.state.yaw);
    const sinY = Math.sin(this.state.yaw);

    const project = (worldX, worldZ) => {
      const dx = worldX - this.player.root.position.x;
      const dz = worldZ - this.player.root.position.z;
      const localRight = -dx * cosY + dz * sinY;
      const localFwd = dx * sinY + dz * cosY;
      let rx = localRight * scale;
      let ry = -localFwd * scale;
      const dist = Math.hypot(rx, ry);
      if (dist > maxR) {
        rx = (rx / dist) * maxR;
        ry = (ry / dist) * maxR;
      }
      return { x: cx + rx, y: cy + ry };
    };

    ctx.fillStyle = 'rgba(0, 240, 255, 0.09)';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, maxR, -Math.PI * 0.65, -Math.PI * 0.35);
    ctx.closePath();
    ctx.fill();

    // Base pad & Carrier
    const padP = project(0, 0);
    ctx.strokeStyle = 'rgba(0, 255, 136, 0.65)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(padP.x, padP.y, 3.8, 0, Math.PI * 2);
    ctx.stroke();

    const carP = project(CARRIER_POS.x, CARRIER_POS.z);
    ctx.fillStyle = '#00ffcc';
    ctx.fillRect(carP.x - 3, carP.y - 5.5, 6, 11);

    // Supply Orbs
    this.supplyCrates.forEach((c) => {
      const cp = project(c.group.position.x, c.group.position.z);
      ctx.fillStyle = '#00ff88';
      ctx.fillRect(cp.x - 2.5, cp.y - 2.5, 5, 5);
    });

    // Hostiles
    this.enemies.forEach((e) => {
      const ep = project(e.mesh.position.x, e.mesh.position.z);
      if (e.isPursuitTarget) {
        // Pulsing gold-orange diamond for fleeing Ace Bandits!
        ctx.fillStyle = '#ff9900';
        ctx.beginPath();
        ctx.moveTo(ep.x, ep.y - 6);
        ctx.lineTo(ep.x + 6, ep.y);
        ctx.lineTo(ep.x, ep.y + 6);
        ctx.lineTo(ep.x - 6, ep.y);
        ctx.closePath();
        ctx.fill();
      } else if (e.type === 'boss') {
        ctx.fillStyle = '#ff44ee';
        ctx.fillRect(ep.x - 5.5, ep.y - 5.5, 11, 11);
      } else if (e.type === 'jet') {
        ctx.fillStyle = '#ff3366';
        ctx.beginPath();
        ctx.moveTo(ep.x, ep.y - 5);
        ctx.lineTo(ep.x + 4.5, ep.y + 4);
        ctx.lineTo(ep.x - 4.5, ep.y + 4);
        ctx.closePath();
        ctx.fill();
      } else if (e.type === 'drone') {
        ctx.fillStyle = '#ff2233';
        ctx.beginPath();
        ctx.arc(ep.x, ep.y, 2.8, 0, Math.PI * 2);
        ctx.fill();
      } else if (e.type === 'heli') {
        ctx.fillStyle = '#ff9922';
        ctx.beginPath();
        ctx.arc(ep.x, ep.y, 4, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = '#ff4444';
        ctx.fillRect(ep.x - 3, ep.y - 3, 6, 6);
      }
    });
  }

  emitHud(force = false) {
    if (!this.callbacks.onHudUpdate) return;
    if (!force && this.hudSyncAccum < 0.065) return;
    this.hudSyncAccum = 0;

    const s = this.state;
    const boss = this.enemies.find((e) => e.type === 'boss');
    const surfaceY = getSurfaceHeightAt(this.player.root.position.x, this.player.root.position.z);

    this.callbacks.onHudUpdate({
      mode: s.mode,
      aircraftName: this.aircraftSpec.name,
      weaponLabel: this.aircraftSpec.weaponName,
      score: s.score,
      wave: s.wave,
      kills: s.kills,
      enemiesLeft: this.enemies.length,
      streak: s.streak,
      alt: Math.max(0, Math.round(this.player.root.position.y - surfaceY)),
      speed: Math.round(s.vel.length() * 3.8),
      weather: s.weatherName,
      music: s.music,
      autoPlay: s.autoPlay,
      aiStatus: s.aiStatus,
      flir: s.flir,
      camMode: s.camMode,
      activeWeapon: s.activeWeapon,
      playerHP: Math.round(s.playerHP),
      maxPlayerHP: s.maxPlayerHP,
      playerShield: Math.round(s.playerShield),
      maxPlayerShield: s.maxPlayerShield,
      carrierHP: Math.round(s.carrierHP),
      maxCarrierHP: s.maxCarrierHP,
      ammoRkt: s.ammoRkt,
      ammoMsl: s.ammoMsl,
      ammoFlr: s.ammoFlr,
      nitroPct: Math.round((s.nitro / Math.max(1, s.maxNitro)) * 100),
      gunHeat: Math.round(s.gunHeat),
      gunOverheated: s.gunOverheated,
      empCD: Number(Math.max(0, s.empCD).toFixed(1)),
      evadeCD: Number(Math.max(0, s.evadeCD).toFixed(1)),
      pursuitTimer: Math.ceil(s.pursuitTimer),
      pursuitTargetsLeft: s.pursuitTargetsLeft,
      samWarning: s.samWarning,
      lowHpWarning: !s.over && s.playerHP > 0 && s.playerHP / s.maxPlayerHP < 0.3,
      repairing: s.repairing,
      commsText: s.commsTimer > 0 ? s.commsText : '',
      over: s.over,
      victory: s.victory,
      boss: boss
        ? {
            name: boss.name,
            hp: Math.max(0, Math.round(boss.hp)),
            mhp: boss.mhp,
            phase2: boss.phase2Triggered,
          }
        : null,
    });
  }

  animate = () => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.animate);

    const rawDt = Math.min(this.clock.getDelta(), 0.05);
    if (this.paused) {
      this.composer.render();
      return;
    }

    const s = this.state;
    let timeScale = 1.0;
    if (s.slowMoTimer > 0) {
      s.slowMoTimer -= rawDt;
      timeScale = 0.38;
    }
    const dt = rawDt * timeScale;

    this.elapsed += dt;
    this.hudSyncAccum += rawDt;

    if (s.fireCD > 0) s.fireCD -= dt;
    if (s.rktCD > 0) s.rktCD -= dt;
    if (s.mslCD > 0) s.mslCD -= dt;
    if (s.flrCD > 0) s.flrCD -= dt;
    if (s.empCD > 0) s.empCD = Math.max(0, s.empCD - dt);
    if (s.evadeCD > 0) s.evadeCD = Math.max(0, s.evadeCD - dt);
    if (s.hitInvulnTimer > 0) s.hitInvulnTimer = Math.max(0, s.hitInvulnTimer - rawDt);
    if (s.collisionCD > 0) s.collisionCD = Math.max(0, s.collisionCD - rawDt);
    if (s.spawnGraceTimer > 0) s.spawnGraceTimer = Math.max(0, s.spawnGraceTimer - rawDt);
    if (s.shieldRegenDelay > 0) s.shieldRegenDelay = Math.max(0, s.shieldRegenDelay - dt);
    if (s.streakTimer > 0) {
      s.streakTimer -= dt;
      if (s.streakTimer <= 0) s.streak = 0;
    }
    if (s.commsTimer > 0) s.commsTimer -= rawDt;

    if (!s.over) {
      this.updateFlight(dt);
      if (this.mouseButtons.left) this.firePrimaryWeapon();
      if (this.mouseButtons.right) this.fireRockets();
    } else {
      this.player.rotors.forEach((r) => {
        r.group.rotation.y += r.speed * 0.25 * dt;
      });
    }

    this.updateCameraAndAim(dt);
    this.updateEnemies(dt);
    this.updateProjectiles(dt);
    this.updateCratesFlaresDebris(dt);
    this.pool.update(dt);
    this.world.updateWorld(dt, this.elapsed);
    this.weather.update(dt, this.player.root.position, s.flir);
    this.updateWaveProgression(dt);

    this.drawRadar();
    this.emitHud(false);
    this.composer.render();
  };

  // ==================== INPUT LISTENERS ====================
  bindEvents() {
    this.onKeyDown = (e) => {
      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (!this.state.over && this.callbacks.onTogglePause) {
          this.callbacks.onTogglePause();
        }
        return;
      }

      if (this.paused) return;
      this.audio.init();
      this.keys[e.code] = true;

      if (e.code === 'Space') {
        e.preventDefault();
        this.fireMissile();
      } else if (e.code === 'Digit1') {
        this.selectWeapon('gun');
      } else if (e.code === 'Digit2') {
        this.selectWeapon('rkt');
      } else if (e.code === 'Digit3') {
        this.selectWeapon('msl');
      } else if (e.code === 'KeyF') {
        this.deployFlares();
      } else if (e.code === 'KeyX') {
        this.triggerBarrelRoll();
      } else if (e.code === 'KeyZ') {
        this.triggerEmpShockwave();
      } else if (e.code === 'KeyN') {
        this.toggleFlir();
      } else if (e.code === 'KeyC') {
        this.cycleCamera();
      } else if (e.code === 'KeyG') {
        this.toggleGear();
      } else if (e.code === 'KeyL') {
        this.toggleSpotlight();
      } else if (e.code === 'KeyM') {
        this.toggleMusic();
      } else if (e.code === 'KeyT') {
        this.toggleAutoPlay();
      } else if (e.code === 'KeyB') {
        this.cycleWeather();
      } else if (e.code === 'KeyV') {
        this.togglePointerLock();
      } else if (e.code === 'KeyR' && this.state.over) {
        if (this.callbacks.onRequestRestart) this.callbacks.onRequestRestart();
        else this.resetGame();
      }
    };

    this.onKeyUp = (e) => {
      this.keys[e.code] = false;
    };

    this.onMouseMove = (e) => {
      if (this.paused || this.state.autoPlay) return;
      const sens = this.settings.mouseSensitivity || 1.15;
      const ySign = this.settings.invertY ? -1 : 1;

      if (this.pointerLocked) {
        this.state.yaw -= e.movementX * 0.0026 * sens;
        this.reticleNdc.y = THREE.MathUtils.clamp(
          this.reticleNdc.y - e.movementY * 0.0024 * sens * ySign,
          -0.7,
          0.7
        );
        this.reticleNdc.x = 0;
      } else {
        const rect = this.renderer.domElement.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        const ny = -(((e.clientY - rect.top) / rect.height) * 2 - 1) * ySign;
        this.reticleNdc.x = THREE.MathUtils.clamp(nx, -0.96, 0.96);
        this.reticleNdc.y = THREE.MathUtils.clamp(ny, -0.88, 0.88);
      }
    };

    this.onMouseDown = (e) => {
      if (this.paused || this.state.over) return;
      if (e.target !== this.renderer.domElement) return;
      if (this.state.camMode === 'orbit') return;
      this.audio.init();
      if (e.button === 0) {
        this.mouseButtons.left = true;
        this.firePrimaryWeapon();
      } else if (e.button === 2) {
        this.mouseButtons.right = true;
        this.fireRockets();
      } else if (e.button === 1) {
        e.preventDefault();
        this.fireMissile();
      }
    };

    this.onMouseUp = (e) => {
      if (e.button === 0) this.mouseButtons.left = false;
      if (e.button === 2) this.mouseButtons.right = false;
    };

    this.onContextMenu = (e) => {
      if (e.target === this.renderer.domElement) e.preventDefault();
    };

    this.onPointerLockChange = () => {
      this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    };

    this.onBlur = () => {
      this.keys = {};
      this.mouseButtons.left = false;
      this.mouseButtons.right = false;
    };

    this.onResize = () => {
      if (this.disposed) return;
      const w = this.container.clientWidth || window.innerWidth;
      const h = this.container.clientHeight || window.innerHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
      this.composer.setSize(w, h);
    };

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('blur', this.onBlur);
    window.addEventListener('resize', this.onResize);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);

    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('blur', this.onBlur);
    window.removeEventListener('resize', this.onResize);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);

    if (document.pointerLockElement === this.renderer.domElement) {
      try {
        document.exitPointerLock();
      } catch {
        // Ignore
      }
    }

    this.enemies.forEach((e) => disposeEnemy(e, this.scene));
    this.enemies.length = 0;

    if (this.player) {
      if (this.player.ownMaterials) {
        this.player.ownMaterials.forEach((m) => m.dispose());
      }
      this.player.root.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
      });
    }

    this.scene.remove(this.speedLines);
    this.speedLineGeo.dispose();
    this.speedLineMat.dispose();
    this.scene.remove(this.empDome);

    this.orbitControls.dispose();
    this.pool.dispose();
    this.weather.dispose();
    this.world.dispose();
    this.mats.dispose();
    this.audio.dispose();

    if (this.skyTex) this.skyTex.dispose();
    if (this.envRT) this.envRT.dispose();
    this.composer.dispose();
    this.renderer.dispose();

    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
