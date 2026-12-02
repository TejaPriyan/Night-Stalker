import * as THREE from 'three';

function wrapAngle(a) {
  let out = a;
  while (out > Math.PI) out -= Math.PI * 2;
  while (out < -Math.PI) out += Math.PI * 2;
  return out;
}

/**
 * Smart Tactical AI Auto-Pilot controller.
 * Chooses optimal targets, avoids skyscrapers, chases fleeing jets with Nitro,
 * leads shots smoothly, fires rockets/missiles, pops flares/Barrel Roll against SAMs,
 * triggers EMP against drone swarms, and collects mid-air Supply Orbs.
 */
export function computeAutoPilotActions({
  playerPos,
  playerYaw,
  state,
  aircraftSpec,
  enemies,
  projectiles,
  supplyCrates,
  buildings,
  camera,
  elapsed,
}) {
  const actions = {
    fwdIn: 0,
    strafeIn: 0,
    climbIn: 0,
    yawIn: 0,
    wantsBoost: false,
    reticleNdcX: 0,
    reticleNdcY: 0.04,
    fireGun: false,
    fireRockets: false,
    fireMissile: false,
    deployFlares: false,
    triggerBarrelRoll: false,
    triggerEmp: false,
    statusText: 'PATROLLING SECTOR',
    targetEnemy: null,
  };

  // 1. Defensive Threat Assessment (incoming missiles & close Kamikaze Drones)
  let urgentMissileDist = Infinity;
  let closeThreatsCount = 0;

  for (let i = 0; i < projectiles.length; i++) {
    const p = projectiles[i];
    if (!p.isFriendly && p.isSAM && !p.divertedByFlare) {
      const d = p.mesh.position.distanceTo(playerPos);
      if (d < urgentMissileDist) urgentMissileDist = d;
      if (d < 78) closeThreatsCount++;
    }
  }

  let closestDrone = null;
  let closestDroneDist = Infinity;
  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i];
    if (e.type === 'drone') {
      const d = e.mesh.position.distanceTo(playerPos);
      if (d < closestDroneDist) {
        closestDroneDist = d;
        closestDrone = e;
      }
      if (d < 78) closeThreatsCount++;
    }
  }

  // Trigger EMP Shockwave when swarmed by 2+ drones/missiles!
  if (closeThreatsCount >= 2 && state.empCD <= 0) {
    actions.triggerEmp = true;
    actions.statusText = 'EMP SWARM DEFENSE';
  } else if (urgentMissileDist < 72) {
    if (state.evadeCD <= 0) {
      actions.triggerBarrelRoll = true;
      actions.statusText = 'EVADING MISSILE [BARREL ROLL]';
    } else if (state.flrCD <= 0 && state.ammoFlr >= 2) {
      actions.deployFlares = true;
      actions.statusText = 'POPPING THERMAL FLARES';
    }
  }

  // 2. Survival Check: Pick up nearby green Supply Orb if Hull/Shield/Ammo low
  const needsHeal =
    state.playerHP < state.maxPlayerHP * 0.65 ||
    state.playerShield < state.maxPlayerShield * 0.45 ||
    state.ammoMsl <= 2;

  let navPoint = null;
  let engageTarget = null;

  if (needsHeal && supplyCrates.length > 0) {
    let bestCrate = null;
    let bestDist = 210;
    for (let i = 0; i < supplyCrates.length; i++) {
      const d = supplyCrates[i].group.position.distanceTo(playerPos);
      if (d < bestDist) {
        bestDist = d;
        bestCrate = supplyCrates[i];
      }
    }
    if (bestCrate) {
      navPoint = bestCrate.group.position.clone();
      actions.statusText = 'RECOVERING SUPPLY ORB';
    }
  }

  // 3. Priority Target Selection
  if (closestDrone && closestDroneDist < 105) {
    engageTarget = closestDrone;
    if (!navPoint) actions.statusText = 'INTERCEPTING SWARM DRONE';
  } else if (enemies.length > 0) {
    let bestScore = Infinity;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      const d = e.mesh.position.distanceTo(playerPos);
      // Strongly prioritize fleeing Pursuit Bandits, Bosses, and airborne Jets
      let weight = 1.0;
      if (e.isPursuitTarget) weight = 0.25;
      else if (e.type === 'boss') weight = 0.45;
      else if (e.type === 'jet') weight = 0.6;
      else if (e.type === 'sam') weight = 0.72;
      else if (e.type === 'heli') weight = 0.78;
      else if (e.type === 'drone') weight = 0.65;

      const score = d * weight;
      if (score < bestScore) {
        bestScore = score;
        engageTarget = e;
      }
    }
  }

  actions.targetEnemy = engageTarget;

  // 4. Flight Navigation & Pursuit Vector
  const fwd = new THREE.Vector3(Math.sin(playerYaw), 0, Math.cos(playerYaw));
  let desiredPoint = navPoint;
  let desiredAlt = 64;

  if (!desiredPoint && engageTarget) {
    const tgtPos = engageTarget.mesh.position.clone();
    tgtPos.y += engageTarget.aimOffsetY || 1.0;
    const dist = tgtPos.distanceTo(playerPos);
    const bulletSpd = aircraftSpec.flight.gunSpeed || 245;

    // Predictive lead intercept point
    const aimPoint = tgtPos.clone();
    if (engageTarget.vel && engageTarget.vel.lengthSq() > 4) {
      aimPoint.addScaledVector(engageTarget.vel, Math.min(0.95, dist / bulletSpd));
    }

    desiredPoint = aimPoint;
    desiredAlt =
      engageTarget.type === 'jet' || engageTarget.type === 'boss' || engageTarget.type === 'heli'
        ? Math.max(36, Math.min(185, aimPoint.y + 4))
        : Math.max(42, aimPoint.y + 28);

    if (actions.statusText === 'PATROLLING SECTOR') {
      actions.statusText = engageTarget.isPursuitTarget
        ? `CHASING ${engageTarget.name}`
        : `ENGAGING ${engageTarget.name}`;
    }

    // Steering angle toward predicted intercept
    const desiredYaw = Math.atan2(aimPoint.x - playerPos.x, aimPoint.z - playerPos.z);
    const yawErr = wrapAngle(desiredYaw - playerYaw);
    actions.yawIn = THREE.MathUtils.clamp(yawErr * 3.1, -2.8, 2.8);

    // Smart pursuit throttle & orbital strafe
    const optimalRange = engageTarget.type === 'boss' ? 115 : engageTarget.type === 'jet' ? 88 : 82;
    if (dist > optimalRange + 25) {
      actions.fwdIn = 1.0;
      if (dist > 140 && state.nitro > 24 && Math.abs(yawErr) < 0.6) {
        actions.wantsBoost = true;
      }
    } else if (dist < optimalRange - 25) {
      actions.fwdIn = -0.55;
    } else {
      actions.fwdIn = engageTarget.type === 'jet' ? 0.75 : 0.25;
    }

    // Evasive lateral weave while keeping nose locked on target!
    actions.strafeIn = Math.sin(elapsed * 1.15) * 0.72;

    // Project lead point into screen NDC so HUD crosshair visibly tracks the target!
    if (camera) {
      const proj = aimPoint.clone().project(camera);
      if (proj.z < 1) {
        actions.reticleNdcX = THREE.MathUtils.clamp(proj.x, -0.82, 0.82);
        actions.reticleNdcY = THREE.MathUtils.clamp(proj.y, -0.75, 0.75);
      }
    }

    // Weapons engagement logic
    const aligned = Math.abs(yawErr) < 0.34;
    if (aligned && dist < 310 && !state.gunOverheated && state.gunHeat < 84) {
      actions.fireGun = true;
    }
    if (
      aligned &&
      dist < 220 &&
      dist > 32 &&
      state.rktCD <= 0 &&
      state.ammoRkt >= 4 &&
      (engageTarget.type === 'boss' ||
        engageTarget.type === 'tank' ||
        engageTarget.type === 'sam' ||
        engageTarget.type === 'convoy' ||
        dist < 130)
    ) {
      actions.fireRockets = true;
    }
    if (
      Math.abs(yawErr) < 0.65 &&
      dist < 360 &&
      dist > 45 &&
      state.mslCD <= 0 &&
      state.ammoMsl > 0 &&
      (engageTarget.isPursuitTarget ||
        engageTarget.type === 'boss' ||
        engageTarget.type === 'jet' ||
        engageTarget.type === 'sam')
    ) {
      actions.fireMissile = true;
    }
  } else if (desiredPoint) {
    // Navigating to Supply Orb
    const desiredYaw = Math.atan2(desiredPoint.x - playerPos.x, desiredPoint.z - playerPos.z);
    const yawErr = wrapAngle(desiredYaw - playerYaw);
    actions.yawIn = THREE.MathUtils.clamp(yawErr * 3.0, -2.6, 2.6);
    actions.fwdIn = 1.0;
    desiredAlt = Math.max(20, desiredPoint.y);
    if (desiredPoint.distanceTo(playerPos) > 75 && state.nitro > 30) {
      actions.wantsBoost = true;
    }
  } else {
    // Scenic high-altitude sky patrol between waves
    const patrolX = Math.cos(elapsed * 0.25) * 180;
    const patrolZ = Math.sin(elapsed * 0.25) * 180;
    const desiredYaw = Math.atan2(patrolX - playerPos.x, patrolZ - playerPos.z);
    const yawErr = wrapAngle(desiredYaw - playerYaw);
    actions.yawIn = THREE.MathUtils.clamp(yawErr * 2.2, -1.8, 1.8);
    actions.fwdIn = 0.7;
    desiredAlt = 72 + Math.sin(elapsed * 0.6) * 18;
  }

  // Altitude controller
  const altErr = desiredAlt - playerPos.y;
  if (Math.abs(altErr) > 4) {
    actions.climbIn = THREE.MathUtils.clamp(altErr / 20, -1, 1);
  }

  // 5. Skyscraper Lookahead Obstacle Avoidance
  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    if (!b.alive) continue;
    if (playerPos.y > b.baseY + b.h + 10) continue;

    // Check 34m and 64m ahead along current heading
    for (let step = 1; step <= 2; step++) {
      const lx = playerPos.x + fwd.x * (step * 32);
      const lz = playerPos.z + fwd.z * (step * 32);
      if (Math.abs(lx - b.x) < b.halfW + 12 && Math.abs(lz - b.z) < b.halfD + 12) {
        actions.climbIn = 1.0;
        actions.strafeIn = playerPos.x >= b.x ? 1.0 : -1.0;
        break;
      }
    }
  }

  return actions;
}
