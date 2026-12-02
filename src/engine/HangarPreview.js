import * as THREE from 'three';
import { createMaterialLibrary } from './Materials.js';
import { createAircraft } from './HelicopterBuilder.js';

export class HangarPreview {
  constructor(container, initialAircraft = 'razorwing', initialSkin = 'crimson') {
    this.container = container;
    this.disposed = false;
    this.pointerX = 0;
    this.pointerY = 0;
    this.currentAircraftId = initialAircraft;

    const width = container.clientWidth || 640;
    const height = container.clientHeight || 420;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(width, height);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.28;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 200);
    this.camera.position.set(12.2, 4.5, 14.2);
    this.camera.lookAt(0, 0.5, 0);

    // Studio hangar lights
    this.scene.add(new THREE.HemisphereLight(0x88ccff, 0x0a1322, 1.5));
    const keyLight = new THREE.DirectionalLight(0xffd0a6, 3.6);
    keyLight.position.set(16, 22, 14);
    this.scene.add(keyLight);

    const cyanRim = new THREE.DirectionalLight(0x00e5ff, 2.4);
    cyanRim.position.set(-18, 10, -14);
    this.scene.add(cyanRim);

    const accentFill = new THREE.PointLight(0xff4466, 1.6, 30);
    accentFill.position.set(0, -2.5, -5);
    this.scene.add(accentFill);

    // Environment reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x0d1d32);
    const envLight1 = new THREE.Mesh(
      new THREE.SphereGeometry(2.5, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0x88e8ff })
    );
    envLight1.position.set(-10, 8, -8);
    envScene.add(envLight1);
    const envLight2 = new THREE.Mesh(
      new THREE.SphereGeometry(2.5, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xffd2a8 })
    );
    envLight2.position.set(10, 12, 10);
    envScene.add(envLight2);
    this.envRT = pmrem.fromScene(envScene);
    this.scene.environment = this.envRT.texture;
    envLight1.geometry.dispose();
    envLight1.material.dispose();
    envLight2.geometry.dispose();
    envLight2.material.dispose();
    pmrem.dispose();

    // Holographic turntable
    this.padGroup = new THREE.Group();
    const ring1 = new THREE.Mesh(
      new THREE.RingGeometry(5.8, 6.15, 64),
      new THREE.MeshBasicMaterial({ color: 0x00f0ff, transparent: true, opacity: 0.52, side: THREE.DoubleSide })
    );
    ring1.rotation.x = -Math.PI / 2;
    ring1.position.y = -1.42;
    this.padGroup.add(ring1);

    const ring2 = new THREE.Mesh(
      new THREE.RingGeometry(7.0, 7.14, 64),
      new THREE.MeshBasicMaterial({ color: 0xff5566, transparent: true, opacity: 0.28, side: THREE.DoubleSide })
    );
    ring2.rotation.x = -Math.PI / 2;
    ring2.position.y = -1.44;
    this.padGroup.add(ring2);

    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(5.8, 6.1, 0.16, 48),
      new THREE.MeshStandardMaterial({ color: 0x0b1626, roughness: 0.42, metalness: 0.76 })
    );
    disc.position.y = -1.52;
    this.padGroup.add(disc);
    this.scene.add(this.padGroup);

    this.mats = createMaterialLibrary(initialSkin);
    this.craft = null;
    this.mountAircraft(initialAircraft);

    this.clock = new THREE.Clock();
    this.elapsed = 0;

    this.onPointerMove = (e) => {
      const rect = this.container.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      this.pointerX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointerY = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    };

    this.onResize = () => {
      if (this.disposed) return;
      const w = this.container.clientWidth || 640;
      const h = this.container.clientHeight || 420;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    };

    container.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('resize', this.onResize);

    this.rafId = requestAnimationFrame(this.animate);
  }

  mountAircraft(aircraftId) {
    let prevYaw = 0.4;
    if (this.craft) {
      prevYaw = this.craft.root.rotation.y;
      if (this.craft.ownMaterials) {
        this.craft.ownMaterials.forEach((m) => m.dispose());
      }
      this.craft.root.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
      });
      this.scene.remove(this.craft.root);
    }
    this.currentAircraftId = aircraftId;
    this.craft = createAircraft(this.scene, this.mats, aircraftId, { enableSpotLight: false });
    this.craft.root.position.set(0, 0.28, 0);
    this.craft.root.rotation.y = prevYaw;
    if (this.craft.blurDisc) this.craft.blurDisc.material.opacity = 0.22;
    this.mats.afterburnerMat.opacity = 0.52;
    this.mats.plasmaBurnerMat.opacity = 0.62;
  }

  setAircraft(aircraftId) {
    if (this.disposed || aircraftId === this.currentAircraftId) return;
    this.mountAircraft(aircraftId);
  }

  setSkin(skinId) {
    if (this.disposed) return;
    this.mats.applyLivery(skinId);
  }

  animate = () => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.animate);

    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.elapsed += dt;

    if (this.craft) {
      this.craft.root.rotation.y += dt * 0.38;
      this.craft.root.position.y = 0.3 + Math.sin(this.elapsed * 1.9) * 0.14;
      this.craft.body.rotation.z = Math.sin(this.elapsed * 0.9) * 0.05;
      this.craft.body.rotation.x = Math.cos(this.elapsed * 0.7) * 0.035;
      this.craft.rotors.forEach((r) => {
        r.group.rotation.y += r.speed * 0.5 * dt;
      });
      if (this.craft.tailRotorSpin) this.craft.tailRotorSpin.rotation.x += dt * 28;
      this.craft.tailBeacon.material.color.setRGB(Math.sin(this.elapsed * 10) > 0.7 ? 5 : 0.15, 0.04, 0.02);
    }

    const targetCamX = 11.8 + this.pointerX * 2.6;
    const targetCamY = 4.3 - this.pointerY * 1.4;
    this.camera.position.x += (targetCamX - this.camera.position.x) * dt * 4;
    this.camera.position.y += (targetCamY - this.camera.position.y) * dt * 4;
    this.camera.lookAt(0, 0.55, 0);

    this.renderer.render(this.scene, this.camera);
  };

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    this.container.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('resize', this.onResize);
    if (this.craft && this.craft.ownMaterials) {
      this.craft.ownMaterials.forEach((m) => m.dispose());
    }
    this.scene.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
    });
    this.padGroup.traverse((obj) => {
      if (obj.material && typeof obj.material.dispose === 'function') obj.material.dispose();
    });
    this.mats.dispose();
    if (this.envRT) this.envRT.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
