import * as THREE from 'three';
import { LIVERIES } from '../config/gameConfig.js';

function getLiveryConfig(skinId) {
  return LIVERIES.find((l) => l.id === skinId) || LIVERIES[0];
}

export function createMaterialLibrary(initialSkin = 'crimson') {
  const disposables = [];
  const track = (item) => {
    disposables.push(item);
    return item;
  };

  // Procedural panel & rivet bump map
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 1024;
  bumpCanvas.height = 1024;
  const bCtx = bumpCanvas.getContext('2d');
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, 1024, 1024);
  bCtx.strokeStyle = '#222222';
  bCtx.lineWidth = 2;
  for (let y = 64; y < 1024; y += 80) {
    bCtx.beginPath();
    bCtx.moveTo(0, y);
    bCtx.lineTo(1024, y);
    bCtx.stroke();
    bCtx.fillStyle = '#dcdcdc';
    for (let x = 16; x < 1024; x += 16) {
      bCtx.fillRect(x, y - 5, 2, 2);
      bCtx.fillRect(x, y + 4, 2, 2);
    }
  }
  for (let x = 64; x < 1024; x += 128) {
    bCtx.beginPath();
    bCtx.moveTo(x, 0);
    bCtx.lineTo(x, 1024);
    bCtx.stroke();
  }
  for (let i = 0; i < 18; i++) {
    const hx = ((i * 173) % 900) + 30;
    const hy = ((i * 293) % 900) + 30;
    bCtx.strokeRect(hx, hy, 54, 36);
  }
  const hullBumpTex = track(new THREE.CanvasTexture(bumpCanvas));
  hullBumpTex.wrapS = THREE.RepeatWrapping;
  hullBumpTex.wrapT = THREE.RepeatWrapping;
  hullBumpTex.repeat.set(2, 2);

  // Dynamic skin albedo canvas
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = 1024;
  albedoCanvas.height = 1024;
  const hullAlbedoTex = track(new THREE.CanvasTexture(albedoCanvas));
  hullAlbedoTex.colorSpace = THREE.SRGBColorSpace;
  hullAlbedoTex.wrapS = THREE.RepeatWrapping;
  hullAlbedoTex.wrapT = THREE.RepeatWrapping;
  hullAlbedoTex.repeat.set(2, 2);

  const hullMat = track(
    new THREE.MeshStandardMaterial({
      map: hullAlbedoTex,
      bumpMap: hullBumpTex,
      bumpScale: 0.018,
      metalness: 0.6,
      roughness: 0.34,
    })
  );

  function applyLivery(skinId) {
    const p = getLiveryConfig(skinId);
    const ctx = albedoCanvas.getContext('2d');
    ctx.fillStyle = p.base;
    ctx.fillRect(0, 0, 1024, 1024);

    for (let i = 0; i < 115; i++) {
      ctx.fillStyle = i % 2 === 0 ? p.c1 : p.c2;
      ctx.beginPath();
      const x = (i * 113) % 1024;
      const y = (i * 197) % 1024;
      ctx.moveTo(x, y);
      ctx.lineTo(x + 124, y + 24);
      ctx.lineTo(x + 92, y + 98);
      ctx.lineTo(x - 24, y + 66);
      ctx.closePath();
      ctx.fill();
    }

    // Stealth hex weave
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1;
    const r = 18;
    for (let y = 0; y < 1024; y += r * 1.5) {
      for (let x = 0; x < 1024; x += r * 1.732) {
        const ox = (Math.round(y / (r * 1.5)) % 2) * (r * 0.866);
        ctx.beginPath();
        for (let s = 0; s < 6; s++) {
          const a = (s * Math.PI) / 3;
          const px = x + ox + Math.cos(a) * r;
          const py = y + Math.sin(a) * r;
          if (s === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.stroke();
      }
    }

    ctx.strokeStyle = p.seam;
    ctx.lineWidth = 2;
    for (let y = 64; y < 1024; y += 80) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(1024, y);
      ctx.stroke();
    }
    for (let x = 64; x < 1024; x += 128) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 1024);
      ctx.stroke();
    }

    ctx.fillStyle = p.stripe;
    ctx.fillRect(0, 472, 1024, 18);
    ctx.font = 'bold 20px Orbitron, sans-serif';
    for (let x = 50; x < 1000; x += 340) {
      ctx.fillText('VX-99 // PURSUIT OPS', x, 462);
    }

    hullAlbedoTex.needsUpdate = true;
    hullMat.metalness = p.metalness;
    hullMat.roughness = p.roughness;
    hullMat.needsUpdate = true;
  }

  applyLivery(initialSkin);

  // Cockpit MFD texture
  const mfdCanvas = document.createElement('canvas');
  mfdCanvas.width = 128;
  mfdCanvas.height = 128;
  const mCtx = mfdCanvas.getContext('2d');
  mCtx.fillStyle = '#020b12';
  mCtx.fillRect(0, 0, 128, 128);
  mCtx.strokeStyle = '#00f0ff';
  mCtx.lineWidth = 3;
  mCtx.strokeRect(6, 6, 116, 116);
  mCtx.beginPath();
  mCtx.arc(64, 64, 38, 0, Math.PI * 2);
  mCtx.stroke();
  mCtx.fillStyle = '#00ff88';
  mCtx.font = 'bold 13px Orbitron, sans-serif';
  mCtx.fillText('LOCK:ON', 28, 68);
  const mfdTex = track(new THREE.CanvasTexture(mfdCanvas));
  const mfdMat = track(new THREE.MeshBasicMaterial({ map: mfdTex }));

  // Core materials
  const darkMetalMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x161b22,
      bumpMap: hullBumpTex,
      bumpScale: 0.01,
      metalness: 0.85,
      roughness: 0.28,
    })
  );
  const chromeMat = track(
    new THREE.MeshStandardMaterial({ color: 0xdde8f4, metalness: 0.94, roughness: 0.14 })
  );
  const rotorBladeMat = track(
    new THREE.MeshStandardMaterial({ color: 0x12151b, metalness: 0.45, roughness: 0.3 })
  );
  const rubberMat = track(
    new THREE.MeshStandardMaterial({ color: 0x111214, roughness: 0.9, metalness: 0.05 })
  );
  const canopyGlassMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x08253d,
      metalness: 0.2,
      roughness: 0.05,
      transmission: 0.65,
      transparent: true,
      opacity: 0.88,
      ior: 1.5,
      reflectivity: 0.94,
    })
  );
  const sensorGlassMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x00ffaa,
      emissive: 0x005544,
      metalness: 0.3,
      roughness: 0.05,
    })
  );
  const hudGlowMat = track(new THREE.MeshBasicMaterial({ color: new THREE.Color(0.0, 2.6, 2.4) }));
  const railGlowMat = track(new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 0.7, 4.5) }));
  const exhaustGlowMat = track(new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 0.15, 0.04) }));
  const afterburnerMat = track(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(3.6, 1.8, 0.4),
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
    })
  );
  const plasmaBurnerMat = track(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.5, 2.6, 5.2),
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    })
  );
  const tipLightMat = track(new THREE.MeshBasicMaterial({ color: new THREE.Color(0.0, 2.8, 1.7) }));

  // Shared projectile, VFX & enemy materials
  const shared = {
    bulletGeo: track(new THREE.CylinderGeometry(0.055, 0.055, 2.3, 5)),
    bulletPlayerMat: track(new THREE.MeshBasicMaterial({ color: new THREE.Color(4.8, 2.7, 0.45) })),
    bulletHeavyGeo: track(new THREE.CylinderGeometry(0.1, 0.1, 2.6, 6)),
    bulletHeavyMat: track(new THREE.MeshBasicMaterial({ color: new THREE.Color(5.5, 1.9, 0.3) })),
    railBoltGeo: track(new THREE.CylinderGeometry(0.08, 0.08, 6.2, 6)),
    railBoltMat: track(new THREE.MeshBasicMaterial({ color: new THREE.Color(1.2, 3.8, 6.0) })),
    rocketGeo: track(new THREE.CylinderGeometry(0.09, 0.1, 1.3, 6)),
    rocketMat: track(new THREE.MeshBasicMaterial({ color: new THREE.Color(5.2, 2.2, 0.4) })),
    missileGeo: track(new THREE.CylinderGeometry(0.08, 0.1, 1.65, 7)),
    missileMat: track(new THREE.MeshBasicMaterial({ color: new THREE.Color(5.8, 3.0, 0.6) })),
    samMat: track(new THREE.MeshBasicMaterial({ color: new THREE.Color(5.0, 0.45, 0.2) })),
    enemyShotGeo: track(new THREE.SphereGeometry(0.22, 6, 6)),
    enemyShotMat: track(new THREE.MeshBasicMaterial({ color: new THREE.Color(4.5, 0.85, 0.2) })),
    bossPlasmaMat: track(new THREE.MeshBasicMaterial({ color: new THREE.Color(4.5, 0.3, 3.8) })),
    flareGeo: track(new THREE.SphereGeometry(0.26, 6, 6)),
    flareMat: track(new THREE.MeshBasicMaterial({ color: new THREE.Color(6.0, 4.4, 1.2) })),
    debrisGeo: track(new THREE.BoxGeometry(1, 1, 1)),
    debrisMat: track(new THREE.MeshStandardMaterial({ color: 0x354659, roughness: 0.8 })),
    crateGeo: track(new THREE.OctahedronGeometry(1.35, 0)),
    crateMat: track(
      new THREE.MeshStandardMaterial({
        color: 0x00ff99,
        emissive: 0x00bb66,
        emissiveIntensity: 0.85,
        metalness: 0.4,
        roughness: 0.2,
      })
    ),
    crateRingGeo: track(new THREE.RingGeometry(1.6, 2.0, 24)),
    crateRingMat: track(
      new THREE.MeshBasicMaterial({
        color: 0x00ffaa,
        transparent: true,
        opacity: 0.8,
        side: THREE.DoubleSide,
      })
    ),
    enemyHeliMat: track(new THREE.MeshStandardMaterial({ color: 0x4b1f22, roughness: 0.45, metalness: 0.64 })),
    enemyJetMat: track(new THREE.MeshStandardMaterial({ color: 0x202530, roughness: 0.32, metalness: 0.82 })),
    enemyJetAccentMat: track(new THREE.MeshBasicMaterial({ color: new THREE.Color(4.5, 0.35, 0.45) })),
    enemyJetBurnerMat: track(
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(5.5, 1.5, 0.35),
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      })
    ),
    enemyDroneMat: track(new THREE.MeshStandardMaterial({ color: 0x2a141c, roughness: 0.38, metalness: 0.78 })),
    enemyDroneCoreMat: track(new THREE.MeshBasicMaterial({ color: new THREE.Color(6.0, 0.2, 0.2) })),
    enemyConvoyMat: track(new THREE.MeshStandardMaterial({ color: 0x3d4d36, roughness: 0.72, metalness: 0.2 })),
    bossHullMat: track(new THREE.MeshStandardMaterial({ color: 0x1e1329, roughness: 0.4, metalness: 0.86 })),
    bossGlowMat: track(new THREE.MeshBasicMaterial({ color: new THREE.Color(3.8, 0.3, 1.8) })),
    bossShieldMat: track(
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(1.5, 0.4, 3.0),
        transparent: true,
        opacity: 0.24,
        wireframe: true,
      })
    ),
    muzzleFlashMat: track(
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(6, 3.8, 0.8),
        transparent: true,
        opacity: 0,
        depthWrite: false,
      })
    ),
    empDomeGeo: track(new THREE.SphereGeometry(1, 24, 16)),
    empDomeMat: track(
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(0.2, 3.2, 4.5),
        transparent: true,
        opacity: 0,
        wireframe: true,
        depthWrite: false,
      })
    ),
    pursuitBeaconMat: track(
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(5, 1.8, 0.2),
      })
    ),
  };

  function dispose() {
    disposables.forEach((item) => {
      if (item && typeof item.dispose === 'function') {
        item.dispose();
      }
    });
  }

  return {
    hullMat,
    mfdMat,
    darkMetalMat,
    chromeMat,
    rotorBladeMat,
    rubberMat,
    canopyGlassMat,
    sensorGlassMat,
    hudGlowMat,
    railGlowMat,
    exhaustGlowMat,
    afterburnerMat,
    plasmaBurnerMat,
    tipLightMat,
    shared,
    applyLivery,
    dispose,
  };
}
