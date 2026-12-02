import * as THREE from 'three';

function createLoftedGeometry(stations) {
  const positions = [];
  const uvs = [];
  const zMin = stations[stations.length - 1].z;
  const zSpan = stations[0].z - zMin || 1;

  for (let i = 0; i < stations.length - 1; i++) {
    const s0 = stations[i];
    const s1 = stations[i + 1];
    const n = s0.pts.length;
    for (let j = 0; j < n; j++) {
      const jNext = (j + 1) % n;
      const p00 = [s0.pts[j][0], s0.pts[j][1], s0.z];
      const p01 = [s0.pts[jNext][0], s0.pts[jNext][1], s0.z];
      const p10 = [s1.pts[j][0], s1.pts[j][1], s1.z];
      const p11 = [s1.pts[jNext][0], s1.pts[jNext][1], s1.z];

      const u0 = (s0.z - zMin) / zSpan;
      const u1 = (s1.z - zMin) / zSpan;
      const v0 = j / n;
      const v1 = (j + 1) / n;

      positions.push(...p00, ...p01, ...p11);
      uvs.push(u0, v0, u0, v1, u1, v1);
      positions.push(...p00, ...p11, ...p10);
      uvs.push(u0, v0, u1, v1, u1, v0);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

function stealthRing(z, wTop, wChine, wBot, yTop, yChine, yBot) {
  return {
    z,
    pts: [
      [0, yTop],
      [wTop, yTop * 0.92],
      [wChine, yChine],
      [wBot, yBot],
      [0, yBot - 0.04],
      [-wBot, yBot],
      [-wChine, yChine],
      [-wTop, yTop * 0.92],
    ],
  };
}

function buildCockpitStation(zPos, yPos, mats) {
  const g = new THREE.Group();
  g.position.set(0, yPos, zPos);

  const tub = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.42, 1.1), mats.darkMetalMat);
  tub.position.y = -0.22;
  g.add(tub);

  const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.68, 0.12), mats.darkMetalMat);
  seatBack.position.set(0, 0.16, -0.4);
  seatBack.rotation.x = -0.18;
  g.add(seatBack);

  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), mats.darkMetalMat);
  helmet.position.set(0, 0.44, -0.22);
  g.add(helmet);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.07, 0.1), mats.hudGlowMat);
  visor.position.set(0, 0.45, -0.14);
  g.add(visor);

  for (let s = -1; s <= 1; s += 2) {
    const mfd = new THREE.Mesh(new THREE.PlaneGeometry(0.19, 0.15), mats.mfdMat);
    mfd.position.set(s * 0.19, 0.1, 0.34);
    mfd.rotation.x = -0.38;
    g.add(mfd);
  }
  return g;
}

function buildRotorAssembly(mats, bladeCount, bladeLen, yOffset, zOffset) {
  const spin = new THREE.Group();
  spin.position.set(0, yOffset, zOffset);

  const hubCap = new THREE.Mesh(new THREE.SphereGeometry(0.36, 12, 10), mats.hullMat);
  hubCap.scale.set(1, 0.52, 1);
  spin.add(hubCap);

  for (let i = 0; i < bladeCount; i++) {
    const bArm = new THREE.Group();
    bArm.rotation.y = (i / bladeCount) * Math.PI * 2;
    const cuff = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 0.62), mats.darkMetalMat);
    cuff.position.z = 0.46;
    bArm.add(cuff);

    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.036, bladeLen), mats.rotorBladeMat);
    blade.position.z = 0.72 + bladeLen * 0.5;
    blade.rotation.x = 0.08;
    blade.castShadow = true;
    bArm.add(blade);

    const strobe = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 6), mats.tipLightMat);
    strobe.position.z = 0.72 + bladeLen;
    bArm.add(strobe);
    spin.add(bArm);
  }
  return spin;
}

function buildLandingGear(body, mats) {
  const landingGear = [];
  const nPivot = new THREE.Group();
  nPivot.position.set(0, -0.45, 3.2);
  const nStrut = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.92, 8), mats.chromeMat);
  nStrut.position.y = -0.44;
  nPivot.add(nStrut);
  for (let w = -1; w <= 1; w += 2) {
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.08, 10), mats.rubberMat);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(w * 0.1, -0.9, 0);
    nPivot.add(wheel);
  }
  body.add(nPivot);
  landingGear.push({ pivot: nPivot, baseRot: 0, retractRot: -Math.PI * 0.45, axis: 'x' });

  for (let s = -1; s <= 1; s += 2) {
    const mPivot = new THREE.Group();
    mPivot.position.set(s * 0.9, -0.42, 0.1);
    const mStrut = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.0, 8), mats.chromeMat);
    mStrut.position.set(s * 0.24, -0.44, 0);
    mStrut.rotation.z = s * -0.22;
    mPivot.add(mStrut);
    const mWheel = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.12, 10), mats.rubberMat);
    mWheel.rotation.z = Math.PI / 2;
    mWheel.position.set(s * 0.5, -0.92, 0);
    mPivot.add(mWheel);
    body.add(mPivot);
    landingGear.push({ pivot: mPivot, baseRot: 0, retractRot: s * Math.PI * 0.45, axis: 'z' });
  }
  return landingGear;
}

export function createAircraft(scene, mats, aircraftId = 'razorwing', { enableSpotLight = true } = {}) {
  const root = new THREE.Group();
  scene.add(root);
  const body = new THREE.Group();
  root.add(body);

  const isRazor = aircraftId === 'razorwing';
  const isTitan = aircraftId === 'titan';
  const isPhantom = aircraftId === 'phantom';
  const isJet = isRazor || isPhantom;
  const matHull = mats.hullMat;

  // 1. Lofted Stealth Fuselage tailored per aircraft variant
  const widthScale = isTitan ? 1.32 : isPhantom ? 0.92 : isRazor ? 0.96 : 1.0;
  const lengthScale = isJet ? 1.12 : 1.0;
  const fuselageStations = [
    stealthRing(5.65 * lengthScale, 0.02, 0.04, 0.02, -0.1, -0.14, -0.18),
    stealthRing(4.9 * lengthScale, 0.34 * widthScale, 0.58 * widthScale, 0.36 * widthScale, 0.14, -0.1, -0.36),
    stealthRing(3.7 * lengthScale, 0.54 * widthScale, 0.95 * widthScale, 0.62 * widthScale, 0.36, -0.05, -0.5),
    stealthRing(2.1, 0.62 * widthScale, 1.18 * widthScale, 0.8 * widthScale, 0.52, 0.04, -0.56),
    stealthRing(0.4, 0.78 * widthScale, 1.32 * widthScale, 0.88 * widthScale, isTitan ? 1.2 : 1.02, 0.1, -0.56),
    stealthRing(-1.6, 0.76 * widthScale, 1.22 * widthScale, 0.78 * widthScale, isTitan ? 1.18 : 0.96, 0.12, -0.5),
    stealthRing(-3.4, 0.46 * widthScale, 0.75 * widthScale, 0.46 * widthScale, 0.64, 0.16, -0.26),
    stealthRing(-5.8, isJet ? 0.36 : 0.24, isJet ? 0.62 : 0.4, isJet ? 0.36 : 0.24, 0.44, 0.18, -0.08),
    stealthRing(-7.6, isJet ? 0.2 : 0.12, isJet ? 0.36 : 0.2, isJet ? 0.2 : 0.12, 0.32, 0.18, 0.02),
    stealthRing(-8.0, 0.01, 0.02, 0.01, 0.22, 0.2, 0.18),
  ];
  const fuselageMesh = new THREE.Mesh(createLoftedGeometry(fuselageStations), matHull);
  fuselageMesh.castShadow = true;
  fuselageMesh.receiveShadow = true;
  body.add(fuselageMesh);

  // Armored Canopy + Frame
  const canopyStations = [
    stealthRing(4.35, 0.1, 0.22, 0.15, 0.22, 0.08, 0.02),
    stealthRing(3.35, 0.36, 0.62, 0.42, 0.72, 0.32, 0.22),
    stealthRing(2.05, 0.46, 0.74, 0.52, 0.96, 0.45, 0.32),
    stealthRing(0.75, 0.48, 0.78, 0.55, 1.04, 0.5, 0.38),
  ];
  const canopyGeo = createLoftedGeometry(canopyStations);
  const canopyGlass = new THREE.Mesh(canopyGeo, mats.canopyGlassMat);
  body.add(canopyGlass);

  const frameColor = isPhantom ? 0xc084fc : isRazor ? 0xff6b2b : isTitan ? 0xffbb22 : 0x00f0ff;
  const ownMaterials = [];
  const frameLineMat = new THREE.LineBasicMaterial({ color: frameColor, transparent: true, opacity: 0.42 });
  ownMaterials.push(frameLineMat);
  const frameLines = new THREE.LineSegments(
    new THREE.WireframeGeometry(canopyGeo),
    frameLineMat
  );
  body.add(frameLines);
  body.add(buildCockpitStation(3.0, 0.32, mats));
  body.add(buildCockpitStation(1.7, 0.48, mats));

  // 2. Twin Jet / Turboshaft Engines & Afterburner Cones
  const afterburnerCones = [];
  const burnerMat = isPhantom ? mats.plasmaBurnerMat : mats.afterburnerMat;
  for (let s = -1; s <= 1; s += 2) {
    const xPos = s * (isTitan ? 1.25 : 0.95);
    const zPos = isJet ? -2.2 : -0.45;
    const len = isJet ? 4.8 : 3.4;

    const nMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, len, 14), matHull);
    nMesh.rotation.x = Math.PI / 2;
    nMesh.position.set(xPos, 0.55, zPos);
    nMesh.castShadow = true;
    body.add(nMesh);

    const scoop = new THREE.Mesh(new THREE.ConeGeometry(0.4, 0.65, 14, 1, true), mats.darkMetalMat);
    scoop.rotation.x = -Math.PI / 2;
    scoop.position.set(xPos, 0.55, zPos + len * 0.52);
    body.add(scoop);

    const exh = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.42, 0.75, 12, 1, true), mats.darkMetalMat);
    exh.rotation.x = Math.PI / 2;
    exh.position.set(xPos, 0.55, zPos - len * 0.55);
    body.add(exh);

    const glow = new THREE.Mesh(new THREE.CircleGeometry(0.33, 14), isPhantom ? mats.railGlowMat : mats.exhaustGlowMat);
    glow.position.set(xPos, 0.55, zPos - len * 0.55 - 0.36);
    glow.rotation.y = Math.PI;
    body.add(glow);

    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(isJet ? 0.38 : 0.3, isJet ? 2.9 : 1.9, 12, 1, true),
      burnerMat
    );
    cone.rotation.x = -Math.PI / 2;
    cone.position.set(xPos, 0.55, zPos - len * 0.55 - (isJet ? 1.7 : 1.2));
    body.add(cone);
    afterburnerCones.push(cone);
  }

  // 3. Variant-Specific Wings, Rotors, Tail & Special Weapons
  const rotors = [];
  let tailRotorSpin = null;
  let blurDisc = null;
  const wingtips = [];

  if (isRazor) {
    // F-44 RAZORWING: Forward-Swept Stealth Jet Wings + Compact VTOL Ducted Fans + Canted V-Tails
    for (let s = -1; s <= 1; s += 2) {
      const mainWing = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.14, 1.8), matHull);
      mainWing.position.set(s * 2.8, 0.05, -0.4);
      mainWing.rotation.y = s * -0.42; // Aggressive forward sweep!
      mainWing.rotation.z = s * -0.06;
      mainWing.castShadow = true;
      body.add(mainWing);

      const canard = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.08, 0.65), matHull);
      canard.position.set(s * 1.45, 0.05, 3.1);
      canard.rotation.y = s * 0.32;
      body.add(canard);

      // Ducted VTOL hover ring embedded in wing root
      const duct = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.14, 8, 20), mats.darkMetalMat);
      duct.rotation.x = Math.PI / 2;
      duct.position.set(s * 2.15, 0.1, 0.15);
      body.add(duct);

      const fan = new THREE.Group();
      fan.position.set(s * 2.15, 0.12, 0.15);
      for (let b = 0; b < 4; b++) {
        const bl = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.03, 1.48), mats.chromeMat);
        bl.rotation.y = (b / 4) * Math.PI * 2;
        fan.add(bl);
      }
      body.add(fan);
      rotors.push({ group: fan, speed: s * 42 });

      // Canted twin V-tails
      const vTail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.2, 1.4), matHull);
      vTail.position.set(s * 1.35, 1.15, -6.2);
      vTail.rotation.z = s * -0.38;
      vTail.rotation.x = -0.28;
      body.add(vTail);

      // Wingtip beacon & contrail anchor
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), mats.tipLightMat);
      tip.position.set(s * 4.85, -0.05, 0.55);
      body.add(tip);
      wingtips.push(new THREE.Vector3(s * 4.85, -0.05, 0.55));
    }
  } else if (isPhantom) {
    // X-09 PHANTOM: Sleek Experimental Delta-Wing Railgun Striker
    for (let s = -1; s <= 1; s += 2) {
      const delta1 = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.12, 2.6), matHull);
      delta1.position.set(s * 2.7, 0.0, -1.6);
      delta1.rotation.y = s * 0.45;
      delta1.castShadow = true;
      body.add(delta1);

      const glowStrip = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.04, 0.12), mats.railGlowMat);
      glowStrip.position.set(s * 2.6, 0.08, -1.4);
      glowStrip.rotation.y = s * 0.45;
      body.add(glowStrip);

      // Twin outward stealth tail fins
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.9, 1.6), matHull);
      fin.position.set(s * 1.85, 0.95, -5.8);
      fin.rotation.z = s * -0.48;
      body.add(fin);

      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), mats.railGlowMat);
      tip.position.set(s * 4.95, 0.0, -2.55);
      body.add(tip);
      wingtips.push(new THREE.Vector3(s * 4.95, 0.0, -2.55));
    }

    // Top dorsal stealth plasma intake spine
    const spine = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.35, 5.2), mats.darkMetalMat);
    spine.position.set(0, 1.05, -2.1);
    body.add(spine);
    const spineGlow = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 4.6), mats.railGlowMat);
    spineGlow.position.set(0, 1.24, -2.1);
    body.add(spineGlow);
  } else {
    // VX-99 NIGHTSTALKER or A-12 TITAN HEAVY (Articulated Rotor Gunships)
    const mast = new THREE.Mesh(
      new THREE.CylinderGeometry(0.13, 0.15, isTitan ? 1.25 : 0.72, 12),
      mats.chromeMat
    );
    mast.position.set(0, isTitan ? 1.9 : 1.5, 0.35);
    body.add(mast);

    const swashplate = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.54, 0.15, 14), mats.darkMetalMat);
    swashplate.position.set(0, 1.68, 0.35);
    body.add(swashplate);

    const mainRotor1 = buildRotorAssembly(mats, isTitan ? 4 : 5, isTitan ? 4.8 : 4.4, 1.9, 0.35);
    body.add(mainRotor1);
    rotors.push({ group: mainRotor1, speed: 34 });

    if (isTitan) {
      // Coaxial counter-rotating upper rotor!
      const mainRotor2 = buildRotorAssembly(mats, 4, 4.4, 2.55, 0.35);
      body.add(mainRotor2);
      rotors.push({ group: mainRotor2, speed: -34 });
    }

    const blurDiscMat = new THREE.MeshBasicMaterial({
      color: 0x182430,
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    ownMaterials.push(blurDiscMat);
    blurDisc = new THREE.Mesh(new THREE.RingGeometry(0.6, 5.35, 36), blurDiscMat);
    blurDisc.rotation.x = Math.PI / 2;
    blurDisc.position.set(0, 1.9, 0.35);
    body.add(blurDisc);

    // Sponson stub wings + weapon pods
    const wingSpan = isTitan ? 2.4 : 1.75;
    for (let s = -1; s <= 1; s += 2) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(wingSpan, 0.16, 0.85), matHull);
      wing.position.set(s * (isTitan ? 2.25 : 1.75), -0.05, 0.25);
      wing.rotation.z = s * -0.08;
      wing.castShadow = true;
      body.add(wing);

      const tipX = s * (isTitan ? 3.45 : 2.62);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 8), mats.tipLightMat);
      tip.position.set(tipX, -0.14, 0.25);
      body.add(tip);
      wingtips.push(new THREE.Vector3(tipX, -0.14, 0.25));

      for (let pIdx = 0; pIdx < 2; pIdx++) {
        const px = s * (1.45 + pIdx * (isTitan ? 0.95 : 0.72));
        const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.3, 0.6), mats.darkMetalMat);
        pylon.position.set(px, -0.22, 0.25);
        body.add(pylon);

        if (pIdx === 0) {
          const pod = new THREE.Mesh(
            new THREE.CylinderGeometry(isTitan ? 0.32 : 0.24, isTitan ? 0.32 : 0.24, 1.35, 10),
            mats.darkMetalMat
          );
          pod.rotation.x = Math.PI / 2;
          pod.position.set(px, -0.44, 0.25);
          body.add(pod);
        } else {
          for (let mx = -1; mx <= 1; mx += 2) {
            const msl = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.2, 7), mats.darkMetalMat);
            msl.rotation.x = Math.PI / 2;
            msl.position.set(px + mx * 0.14, -0.46, 0.25);
            body.add(msl);
          }
        }
      }
    }

    // Tail fin & fenestron
    const tailFin = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.85, 1.15), matHull);
    tailFin.position.set(0, 1.1, -7.5);
    tailFin.rotation.x = -0.32;
    body.add(tailFin);

    const hStab = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.09, 0.6), matHull);
    hStab.position.set(0, 0.58, -7.1);
    body.add(hStab);

    tailRotorSpin = new THREE.Group();
    tailRotorSpin.position.set(0.18, 1.15, -7.55);
    for (let i = 0; i < 4; i++) {
      const tArm = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.02, 0.95), mats.chromeMat);
      tArm.rotation.x = (i / 4) * Math.PI * 2;
      tailRotorSpin.add(tArm);
    }
    body.add(tailRotorSpin);
  }

  // Tail strobe beacon
  const tailBeaconMat = new THREE.MeshBasicMaterial({ color: 0xff1111 });
  ownMaterials.push(tailBeaconMat);
  const tailBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 8), tailBeaconMat);
  tailBeacon.position.set(0, isJet ? 0.65 : 2.05, -7.85);
  body.add(tailBeacon);

  // Nose FLIR pod
  const flirPod = new THREE.Group();
  flirPod.position.set(0, -0.28, 4.9);
  flirPod.add(new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), mats.darkMetalMat));
  const flirLens = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.08, 10), mats.sensorGlassMat);
  flirLens.rotation.x = Math.PI / 2;
  flirLens.position.set(0, 0, 0.22);
  flirPod.add(flirLens);
  body.add(flirPod);

  // Chin Weapon Gimbal (Rotary / Twin Vulcan / Heavy 40mm / EM Plasma Railgun)
  const chinGimbal = new THREE.Group();
  chinGimbal.position.set(0, -0.56, 3.85);
  chinGimbal.add(new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.34, 0.22, 10), mats.darkMetalMat));

  const gunPitchGroup = new THREE.Group();
  gunPitchGroup.position.set(0, -0.12, 0);
  chinGimbal.add(gunPitchGroup);

  const barrelCluster = new THREE.Group();
  if (isPhantom) {
    // EM-90 Railgun twin electromagnetic rails
    for (let r = -1; r <= 1; r += 2) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.14, 2.7), mats.darkMetalMat);
      rail.position.set(r * 0.11, 0, 1.55);
      barrelCluster.add(rail);
    }
    const coreBeam = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 2.5), mats.railGlowMat);
    coreBeam.position.set(0, 0, 1.5);
    barrelCluster.add(coreBeam);
  } else if (isRazor) {
    // Twin side-by-side Vulcan autocannons
    for (let b = -1; b <= 1; b += 2) {
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.1, 8), mats.chromeMat);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(b * 0.18, 0, 1.35);
      barrelCluster.add(barrel);
    }
  } else if (isTitan) {
    // Heavy 40mm cannon barrel + recoil shroud
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.1, 2.35, 10), mats.chromeMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0, 1.45);
    barrelCluster.add(barrel);
  } else {
    // Classic 3-barrel 30mm rotary
    for (let b = 0; b < 3; b++) {
      const ba = (b / 3) * Math.PI * 2;
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 1.9, 7), mats.chromeMat);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(Math.cos(ba) * 0.075, Math.sin(ba) * 0.075, 1.35);
      barrelCluster.add(barrel);
    }
  }
  gunPitchGroup.add(barrelCluster);

  const muzzleFlash = new THREE.Mesh(new THREE.SphereGeometry(0.38, 8, 8), mats.shared.muzzleFlashMat);
  muzzleFlash.position.set(0, 0, 2.65);
  gunPitchGroup.add(muzzleFlash);

  let spotLight = null;
  let spotTarget = null;
  if (enableSpotLight) {
    spotLight = new THREE.SpotLight(0xaae8ff, 7.5, 220, Math.PI / 6, 0.45, 1.0);
    spotLight.position.set(0, -0.15, 0.5);
    spotTarget = new THREE.Object3D();
    spotTarget.position.set(0, -5, 60);
    scene.add(spotTarget);
    spotLight.target = spotTarget;
    gunPitchGroup.add(spotLight);
  }

  body.add(chinGimbal);

  const landingGear = buildLandingGear(body, mats);

  return {
    aircraftId,
    isJet,
    root,
    body,
    rotors,
    tailRotorSpin,
    blurDisc,
    chinGimbal,
    gunPitchGroup,
    barrelCluster,
    muzzleFlash,
    flirPod,
    spotLight,
    spotTarget,
    landingGear,
    tailBeacon,
    afterburnerCones,
    wingtips,
    ownMaterials,
  };
}
