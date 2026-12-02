import * as THREE from 'three';

export const CARRIER_POS = new THREE.Vector3(360, 0, 360);
export const WORLD_BOUND = 680;
export const SKY_CEILING = 240;

export function getTerrainHeight(x, z) {
  const dist = Math.hypot(x, z);
  const padFactor = Math.min(1, Math.max(0, (dist - 22) / 36));

  // Ocean basin around carrier (+x, +z quadrant)
  const oceanFactor =
    x > 165 && z > 165
      ? Math.max(0, 1 - Math.min(1, Math.hypot(Math.max(0, x - 165), Math.max(0, z - 165)) / 65))
      : 1;

  const wave =
    Math.sin(x * 0.011) * 4.5 +
    Math.cos(z * 0.01) * 5.2 +
    Math.sin(x * 0.032 + z * 0.025) * 1.8;

  const h = wave * padFactor * oceanFactor - (1 - oceanFactor) * 5.5;
  return h - 0.45;
}

export function getSurfaceHeightAt(x, z) {
  if (Math.abs(x - CARRIER_POS.x) < 17.5 && Math.abs(z - CARRIER_POS.z) < 50) {
    return 5.65;
  }
  if (Math.hypot(x, z) < 13.5) {
    return 0.0;
  }
  return Math.max(-0.4, getTerrainHeight(x, z));
}

export function buildWorld(scene, mats) {
  const worldGroup = new THREE.Group();
  scene.add(worldGroup);

  // 1. Main Base Helipad + Repair Ring
  const padCanvas = document.createElement('canvas');
  padCanvas.width = 512;
  padCanvas.height = 512;
  const pCtx = padCanvas.getContext('2d');
  pCtx.fillStyle = '#111722';
  pCtx.fillRect(0, 0, 512, 512);
  pCtx.strokeStyle = '#1d2635';
  pCtx.lineWidth = 2;
  for (let i = 0; i <= 512; i += 32) {
    pCtx.beginPath();
    pCtx.moveTo(i, 0);
    pCtx.lineTo(i, 512);
    pCtx.stroke();
    pCtx.beginPath();
    pCtx.moveTo(0, i);
    pCtx.lineTo(512, i);
    pCtx.stroke();
  }
  pCtx.strokeStyle = '#e5a900';
  pCtx.lineWidth = 10;
  pCtx.beginPath();
  pCtx.arc(256, 256, 190, 0, Math.PI * 2);
  pCtx.stroke();
  pCtx.strokeStyle = 'rgba(0, 240, 255, 0.7)';
  pCtx.lineWidth = 4;
  pCtx.beginPath();
  pCtx.arc(256, 256, 222, 0, Math.PI * 2);
  pCtx.stroke();
  pCtx.fillStyle = '#e5a900';
  pCtx.fillRect(185, 155, 28, 202);
  pCtx.fillRect(299, 155, 28, 202);
  pCtx.fillRect(185, 242, 142, 28);

  const padTex = new THREE.CanvasTexture(padCanvas);
  padTex.colorSpace = THREE.SRGBColorSpace;
  const helipad = new THREE.Mesh(
    new THREE.CylinderGeometry(13, 13.8, 0.48, 48),
    new THREE.MeshStandardMaterial({ map: padTex, roughness: 0.62, metalness: 0.35 })
  );
  helipad.position.y = -0.24;
  helipad.receiveShadow = true;
  worldGroup.add(helipad);

  const repairRingMat = new THREE.MeshBasicMaterial({
    color: 0x00ff88,
    transparent: true,
    opacity: 0.3,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const helipadBeacon = new THREE.Mesh(new THREE.RingGeometry(12.6, 13.6, 48), repairRingMat);
  helipadBeacon.rotation.x = -Math.PI / 2;
  helipadBeacon.position.y = 0.16;
  worldGroup.add(helipadBeacon);

  // 2. Vast 1500m Tactical Terrain
  const terrainGeo = new THREE.PlaneGeometry(1500, 1500, 86, 86);
  const posAttr = terrainGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const px = posAttr.getX(i);
    const py = posAttr.getY(i);
    const h = getTerrainHeight(px, -py) + 0.45;
    posAttr.setZ(i, h);
  }
  terrainGeo.computeVertexNormals();
  const terrain = new THREE.Mesh(
    terrainGeo,
    new THREE.MeshStandardMaterial({ color: 0x091321, roughness: 0.86, metalness: 0.16 })
  );
  terrain.rotation.x = -Math.PI / 2;
  terrain.position.y = -0.45;
  terrain.receiveShadow = true;
  worldGroup.add(terrain);

  const gridHelper = new THREE.GridHelper(1200, 72, 0x0e445e, 0x081c2b);
  gridHelper.position.y = 0.08;
  gridHelper.material.transparent = true;
  gridHelper.material.opacity = 0.22;
  worldGroup.add(gridHelper);

  // 3. Dramatic Perimeter Mountain Peaks (Towering up to 170m!)
  const mtnMat = new THREE.MeshStandardMaterial({ color: 0x162436, roughness: 0.9, metalness: 0.1 });
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const r = 640 + ((i * 37) % 90);
    const radius = 65 + ((i * 23) % 45);
    const height = 110 + ((i * 31) % 85);
    const mtn = new THREE.Mesh(new THREE.ConeGeometry(radius, height, 6), mtnMat);
    mtn.position.set(Math.cos(a) * r, height * 0.42 - 8, Math.sin(a) * r);
    worldGroup.add(mtn);
  }

  // 4. Ocean Plane
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x06243f,
    roughness: 0.14,
    metalness: 0.84,
  });
  const water = new THREE.Mesh(new THREE.PlaneGeometry(780, 780, 18, 18), waterMat);
  water.rotation.x = -Math.PI / 2;
  water.position.set(380, -0.42, 380);
  water.receiveShadow = true;
  worldGroup.add(water);

  // 5. CVN-78 Aircraft Carrier
  const carrierGroup = new THREE.Group();
  const carrierDeckMat = new THREE.MeshStandardMaterial({ color: 0x1b2431, roughness: 0.68, metalness: 0.32 });
  const cDeck = new THREE.Mesh(new THREE.BoxGeometry(34, 2.2, 100), carrierDeckMat);
  cDeck.position.y = 4.55;
  cDeck.castShadow = true;
  cDeck.receiveShadow = true;
  carrierGroup.add(cDeck);

  const cHull = new THREE.Mesh(new THREE.BoxGeometry(27, 7.5, 94), mats.darkMetalMat);
  cHull.position.y = 0.5;
  carrierGroup.add(cHull);

  const cIsland = new THREE.Mesh(new THREE.BoxGeometry(6.5, 11.5, 17), mats.darkMetalMat);
  cIsland.position.set(12, 11.2, -12);
  carrierGroup.add(cIsland);

  const cTower = new THREE.Mesh(new THREE.BoxGeometry(3.5, 7.5, 4.5), mats.chromeMat);
  cTower.position.set(12, 20.5, -12);
  carrierGroup.add(cTower);

  const cRadar = new THREE.Mesh(
    new THREE.SphereGeometry(2.3, 10, 8),
    new THREE.MeshBasicMaterial({ color: 0x00f0ff, wireframe: true })
  );
  cRadar.position.set(12, 25, -12);
  carrierGroup.add(cRadar);

  const cLine = new THREE.Mesh(
    new THREE.PlaneGeometry(1.3, 74),
    new THREE.MeshBasicMaterial({ color: 0xffffff })
  );
  cLine.rotation.x = -Math.PI / 2;
  cLine.position.set(-5, 5.68, 0);
  carrierGroup.add(cLine);

  const cCircle = new THREE.Mesh(
    new THREE.RingGeometry(4.2, 5.0, 28),
    new THREE.MeshBasicMaterial({ color: 0xffcc00, side: THREE.DoubleSide })
  );
  cCircle.rotation.x = -Math.PI / 2;
  cCircle.position.set(-5, 5.7, 20);
  carrierGroup.add(cCircle);

  carrierGroup.position.copy(CARRIER_POS);
  worldGroup.add(carrierGroup);

  // 6. High-Rise Destructible Metropolis (Tall Skyscrapers up to 96m for Thrilling Canyon Chases!)
  const winTextures = [];
  for (let t = 0; t < 3; t++) {
    const wc = document.createElement('canvas');
    wc.width = 256;
    wc.height = 512;
    const wCtx = wc.getContext('2d');
    const baseHue = 208 + t * 14;
    wCtx.fillStyle = `hsl(${baseHue}, 28%, ${14 + t * 4}%)`;
    wCtx.fillRect(0, 0, 256, 512);
    for (let wy = 14; wy < 498; wy += 24) {
      for (let wx = 12; wx < 244; wx += 22) {
        const lit = ((wx * 13 + wy * 7 + t * 31) % 10) > 3;
        wCtx.fillStyle = lit
          ? t === 2
            ? 'rgba(80, 225, 255, 0.88)'
            : t === 1
              ? 'rgba(255, 150, 95, 0.85)'
              : 'rgba(255, 214, 130, 0.85)'
          : 'rgba(10, 18, 28, 0.78)';
        wCtx.fillRect(wx, wy, 12, 14);
      }
    }
    const tex = new THREE.CanvasTexture(wc);
    tex.colorSpace = THREE.SRGBColorSpace;
    winTextures.push(tex);
  }

  const buildingMats = winTextures.map(
    (tex) =>
      new THREE.MeshStandardMaterial({
        map: tex,
        emissiveMap: tex,
        emissive: new THREE.Color(0x403528),
        emissiveIntensity: 0.5,
        roughness: 0.55,
        metalness: 0.45,
      })
  );

  const buildings = [];
  let seed = 1337;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  for (let i = 0; i < 82; i++) {
    const x = (rand() - 0.5) * 860;
    const z = (rand() - 0.5) * 860;
    if (Math.hypot(x, z) < 55) continue;
    if (x > 160 && z > 160) continue;

    const w = 10 + rand() * 14;
    const h = 24 + rand() * 72; // Tall urban canyon towers!
    const d = 10 + rand() * 14;
    const groundY = getTerrainHeight(x, z);

    const g = new THREE.Group();
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, d),
      buildingMats[i % buildingMats.length]
    );
    mesh.position.y = h / 2;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    g.add(mesh);

    if (h > 48) {
      const beacon = new THREE.Mesh(
        new THREE.SphereGeometry(0.45, 6, 6),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(4.2, 0.3, 0.25) })
      );
      beacon.position.y = h + 0.6;
      g.add(beacon);
    }

    g.position.set(x, groundY, z);
    worldGroup.add(g);

    buildings.push({
      group: g,
      mesh,
      x,
      z,
      baseY: groundY,
      halfW: w / 2 + 0.8,
      halfD: d / 2 + 0.8,
      h,
      hp: h * 3.0,
      maxHp: h * 3.0,
      alive: true,
    });
  }

  // 7. High-Altitude Volumetric Cloud Deck (110m - 205m sky layer!)
  const cloudsGroup = new THREE.Group();
  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0x3b587a,
    emissive: 0x0b1a2e,
    roughness: 0.95,
    metalness: 0.0,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  const puffGeo = new THREE.DodecahedronGeometry(1, 1);

  for (let c = 0; c < 44; c++) {
    const cluster = new THREE.Group();
    const cx = (rand() - 0.5) * 1250;
    const cy = 112 + rand() * 92;
    const cz = (rand() - 0.5) * 1250;
    const puffs = 3 + Math.floor(rand() * 3);
    for (let p = 0; p < puffs; p++) {
      const puff = new THREE.Mesh(puffGeo, cloudMat);
      puff.position.set((rand() - 0.5) * 32, (rand() - 0.5) * 8, (rand() - 0.5) * 26);
      puff.scale.set(16 + rand() * 22, 6 + rand() * 7, 14 + rand() * 20);
      cluster.add(puff);
    }
    cluster.position.set(cx, cy, cz);
    cloudsGroup.add(cluster);
  }
  worldGroup.add(cloudsGroup);

  // 8. Aerial Nitro Boost Rings scattered across the High-Altitude Chase Sky!
  const boostRings = [];
  const ringGeo = new THREE.TorusGeometry(9.5, 0.55, 8, 28);
  const ringMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0.2, 3.2, 4.5),
    transparent: true,
    opacity: 0.72,
  });
  const ringSpots = [
    [0, 58, 120],
    [130, 82, 40],
    [-145, 92, 110],
    [90, 125, -155],
    [-180, 68, -140],
    [220, 74, 210],
    [-60, 138, 260],
    [260, 110, -40],
  ];
  ringSpots.forEach(([rx, ry, rz], idx) => {
    const mesh = new THREE.Mesh(ringGeo, ringMat);
    mesh.position.set(rx, ry, rz);
    mesh.rotation.y = (idx * Math.PI) / 4;
    worldGroup.add(mesh);
    boostRings.push({ mesh, cooldown: 0 });
  });

  function resetBuildings() {
    buildings.forEach((b) => {
      b.alive = true;
      b.hp = b.maxHp;
      b.group.visible = true;
      b.group.position.y = b.baseY;
    });
    boostRings.forEach((r) => {
      r.cooldown = 0;
    });
  }

  function updateWorld(dt, elapsed) {
    water.position.y = -0.42 + Math.sin(elapsed * 1.6) * 0.12;
    cRadar.rotation.y += dt * 1.8;
    helipadBeacon.material.opacity = 0.2 + Math.sin(elapsed * 3.5) * 0.12;
    cloudsGroup.rotation.y += dt * 0.004;
    boostRings.forEach((r, i) => {
      r.mesh.rotation.z = elapsed * 0.9 + i;
      if (r.cooldown > 0) r.cooldown -= dt;
    });
  }

  function dispose() {
    const sharedMats = new Set([mats.darkMetalMat, mats.chromeMat]);
    worldGroup.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        const list = Array.isArray(obj.material) ? obj.material : [obj.material];
        list.forEach((m) => {
          if (!sharedMats.has(m)) m.dispose();
        });
      }
    });
    padTex.dispose();
    winTextures.forEach((t) => t.dispose());
    scene.remove(worldGroup);
  }

  return {
    worldGroup,
    carrierGroup,
    buildings,
    boostRings,
    water,
    resetBuildings,
    updateWorld,
    dispose,
  };
}
