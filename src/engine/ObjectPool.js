import * as THREE from 'three';

export class ObjectPool {
  constructor(scene) {
    this.scene = scene;
    this.partGeo = new THREE.SphereGeometry(0.22, 6, 6);
    this.smokeGeo = new THREE.SphereGeometry(0.34, 6, 6);
    this.flashGeo = new THREE.SphereGeometry(1.0, 10, 8);
    this.ringGeo = new THREE.RingGeometry(0.35, 0.72, 24);

    this.freeParticles = [];
    this.activeParticles = [];

    this.freeSmoke = [];
    this.activeSmoke = [];

    this.freeFlashes = [];
    this.activeFlashes = [];

    this.freeRings = [];
    this.activeRings = [];
  }

  spawnParticle(pos, vel, colorHex, size = 1, maxLife = 0.7, grav = 8) {
    let p = this.freeParticles.pop();
    if (!p) {
      const mat = new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 1,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.partGeo, mat);
      this.scene.add(mesh);
      p = { mesh, mat, vel: new THREE.Vector3(), life: 0, maxLife: 1, grav: 8 };
    } else {
      p.mesh.visible = true;
      p.mat.color.setHex(colorHex);
      p.mat.opacity = 1;
    }
    p.mesh.position.copy(pos);
    p.mesh.scale.setScalar(size);
    p.vel.copy(vel);
    p.life = maxLife;
    p.maxLife = maxLife;
    p.grav = grav;
    this.activeParticles.push(p);
    return p;
  }

  spawnSmoke(pos, colorHex = 0xb0c4de) {
    let s = this.freeSmoke.pop();
    if (!s) {
      const mat = new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.smokeGeo, mat);
      this.scene.add(mesh);
      s = { mesh, mat, vel: new THREE.Vector3(), life: 0, maxLife: 0.6 };
    } else {
      s.mesh.visible = true;
      s.mat.color.setHex(colorHex);
      s.mat.opacity = 0.42;
    }
    s.mesh.position.copy(pos);
    s.mesh.scale.setScalar(0.65);
    s.vel.set((Math.random() - 0.5) * 0.8, 0.8 + Math.random() * 0.6, (Math.random() - 0.5) * 0.8);
    s.life = 0.6;
    s.maxLife = 0.6;
    this.activeSmoke.push(s);
    return s;
  }

  spawnExplosion(pos, size = 1, color = 0xff6622) {
    // 1. Flash core sphere
    let flash = this.freeFlashes.pop();
    if (!flash) {
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(6, 3.6, 1.2),
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.flashGeo, mat);
      this.scene.add(mesh);
      flash = { mesh, mat, life: 0, maxLife: 0.24, scaleSpd: 14 };
    } else {
      flash.mesh.visible = true;
      flash.mat.opacity = 0.92;
    }
    flash.mesh.position.copy(pos);
    flash.mesh.scale.setScalar(size * 0.9);
    flash.life = 0.24;
    flash.maxLife = 0.24;
    flash.scaleSpd = 12 * size;
    this.activeFlashes.push(flash);

    // 2. Pooled spark & fire particles
    const cnt = Math.min(36, 10 + Math.floor(size * 9));
    const tmpVel = new THREE.Vector3();
    for (let i = 0; i < cnt; i++) {
      tmpVel
        .set(Math.random() - 0.5, Math.random() * 1.15, Math.random() - 0.5)
        .multiplyScalar(size * 11);
      this.spawnParticle(
        pos,
        tmpVel,
        i % 3 === 0 ? 0xffdd66 : color,
        0.75 + Math.random() * size * 0.9,
        0.45 + Math.random() * 0.55,
        9
      );
    }

    // 3. Expanding ground/air shockwave ring
    let ring = this.freeRings.pop();
    if (!ring) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffcc44,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.ringGeo, mat);
      mesh.rotation.x = -Math.PI / 2;
      this.scene.add(mesh);
      ring = { mesh, mat, life: 0, maxLife: 0.45, scaleSpd: 20 };
    } else {
      ring.mesh.visible = true;
      ring.mat.opacity = 0.85;
    }
    ring.mesh.position.copy(pos);
    ring.mesh.position.y += 0.15;
    ring.mesh.scale.setScalar(size * 0.8);
    ring.life = 0.45;
    ring.maxLife = 0.45;
    ring.scaleSpd = 18 * size;
    this.activeRings.push(ring);
  }

  update(dt) {
    for (let i = this.activeParticles.length - 1; i >= 0; i--) {
      const p = this.activeParticles[i];
      p.vel.y -= p.grav * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.life -= dt;
      p.mat.opacity = Math.max(0, p.life / p.maxLife);
      if (p.life <= 0) {
        p.mesh.visible = false;
        this.activeParticles.splice(i, 1);
        this.freeParticles.push(p);
      }
    }

    for (let i = this.activeSmoke.length - 1; i >= 0; i--) {
      const s = this.activeSmoke[i];
      s.mesh.position.addScaledVector(s.vel, dt);
      s.mesh.scale.addScalar(dt * 1.45);
      s.life -= dt;
      s.mat.opacity = Math.max(0, (s.life / s.maxLife) * 0.42);
      if (s.life <= 0) {
        s.mesh.visible = false;
        this.activeSmoke.splice(i, 1);
        this.freeSmoke.push(s);
      }
    }

    for (let i = this.activeFlashes.length - 1; i >= 0; i--) {
      const f = this.activeFlashes[i];
      f.life -= dt;
      f.mesh.scale.addScalar(dt * f.scaleSpd);
      f.mat.opacity = Math.max(0, (f.life / f.maxLife) * 0.92);
      if (f.life <= 0) {
        f.mesh.visible = false;
        this.activeFlashes.splice(i, 1);
        this.freeFlashes.push(f);
      }
    }

    for (let i = this.activeRings.length - 1; i >= 0; i--) {
      const r = this.activeRings[i];
      r.life -= dt;
      r.mesh.scale.addScalar(dt * r.scaleSpd);
      r.mat.opacity = Math.max(0, (r.life / r.maxLife) * 0.85);
      if (r.life <= 0) {
        r.mesh.visible = false;
        this.activeRings.splice(i, 1);
        this.freeRings.push(r);
      }
    }
  }

  clearActive() {
    while (this.activeParticles.length) {
      const p = this.activeParticles.pop();
      p.mesh.visible = false;
      this.freeParticles.push(p);
    }
    while (this.activeSmoke.length) {
      const s = this.activeSmoke.pop();
      s.mesh.visible = false;
      this.freeSmoke.push(s);
    }
    while (this.activeFlashes.length) {
      const f = this.activeFlashes.pop();
      f.mesh.visible = false;
      this.freeFlashes.push(f);
    }
    while (this.activeRings.length) {
      const r = this.activeRings.pop();
      r.mesh.visible = false;
      this.freeRings.push(r);
    }
  }

  dispose() {
    const disposeGroup = (list) => {
      list.forEach((item) => {
        this.scene.remove(item.mesh);
        item.mat.dispose();
      });
      list.length = 0;
    };
    disposeGroup(this.freeParticles);
    disposeGroup(this.activeParticles);
    disposeGroup(this.freeSmoke);
    disposeGroup(this.activeSmoke);
    disposeGroup(this.freeFlashes);
    disposeGroup(this.activeFlashes);
    disposeGroup(this.freeRings);
    disposeGroup(this.activeRings);
    this.partGeo.dispose();
    this.smokeGeo.dispose();
    this.flashGeo.dispose();
    this.ringGeo.dispose();
  }
}
