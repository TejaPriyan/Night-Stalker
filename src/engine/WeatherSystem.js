import * as THREE from 'three';
import { WEATHER_NAMES } from '../config/gameConfig.js';

export class WeatherSystem {
  constructor(scene, lightningLight, callbacks = {}) {
    this.scene = scene;
    this.lightningLight = lightningLight;
    this.callbacks = callbacks;

    this.state = 0; // 0: CLEAR, 1: RAIN, 2: STORM, 3: FOG
    this.timer = 0;
    this.lightningTimer = 4.0;
    this.flashTimer = 0;

    this.rainCount = 1400;
    this.rainGeo = new THREE.BufferGeometry();
    const rainPos = new Float32Array(this.rainCount * 3);
    this.rainVel = new Float32Array(this.rainCount);

    for (let i = 0; i < this.rainCount; i++) {
      rainPos[i * 3] = (Math.random() - 0.5) * 140;
      rainPos[i * 3 + 1] = Math.random() * 70;
      rainPos[i * 3 + 2] = (Math.random() - 0.5) * 140;
      this.rainVel[i] = 30 + Math.random() * 16;
    }

    this.rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
    this.rainMat = new THREE.PointsMaterial({
      color: 0x90aacc,
      size: 0.16,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.rainPoints = new THREE.Points(this.rainGeo, this.rainMat);
    this.scene.add(this.rainPoints);
  }

  getWeatherName() {
    return WEATHER_NAMES[this.state];
  }

  cycleWeather() {
    this.state = (this.state + 1) % WEATHER_NAMES.length;
    this.timer = 0;
    if (this.callbacks.onWeatherChange) {
      this.callbacks.onWeatherChange(this.getWeatherName());
    }
    return this.getWeatherName();
  }

  reset() {
    this.state = 0;
    this.timer = 0;
    this.flashTimer = 0;
    this.lightningLight.intensity = 0;
    this.rainMat.opacity = 0;
    if (this.callbacks.onWeatherChange) {
      this.callbacks.onWeatherChange(this.getWeatherName());
    }
  }

  update(dt, playerPos, isFlir) {
    this.timer += dt;
    if (this.timer > 42) {
      this.timer = 0;
      this.state = (this.state + 1) % WEATHER_NAMES.length;
      if (this.callbacks.onWeatherChange) {
        this.callbacks.onWeatherChange(this.getWeatherName());
      }
    }

    const targetRain = this.state === 1 ? 0.52 : this.state === 2 ? 0.85 : 0;
    this.rainMat.opacity += (targetRain - this.rainMat.opacity) * Math.min(1, dt * 1.2);

    if (this.rainMat.opacity > 0.02) {
      const rp = this.rainGeo.attributes.position.array;
      for (let i = 0; i < this.rainCount; i++) {
        rp[i * 3 + 1] -= this.rainVel[i] * dt;
        if (rp[i * 3 + 1] < 0) {
          rp[i * 3 + 1] = 62 + Math.random() * 12;
          rp[i * 3] = playerPos.x + (Math.random() - 0.5) * 140;
          rp[i * 3 + 2] = playerPos.z + (Math.random() - 0.5) * 140;
        }
      }
      this.rainGeo.attributes.position.needsUpdate = true;
    }

    if (this.flashTimer > 0) {
      this.flashTimer -= dt;
      if (this.flashTimer <= 0) {
        this.lightningLight.intensity = 0;
        if (this.callbacks.onLightning) this.callbacks.onLightning(false);
      }
    }

    if (this.state === 2) {
      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) {
        this.lightningTimer = 4.0 + Math.random() * 6.5;
        this.lightningLight.intensity = 7.5;
        this.flashTimer = 0.12;
        if (this.callbacks.onLightning) this.callbacks.onLightning(true);
      }
    }

    const targetFog = this.state === 3 ? 0.0068 : this.state === 2 ? 0.0042 : 0.0022;
    this.scene.fog.density += (targetFog - this.scene.fog.density) * Math.min(1, dt * 0.45);
    this.scene.fog.color.setHex(isFlir ? 0x00240b : 0x07101f);
  }

  dispose() {
    this.scene.remove(this.rainPoints);
    this.rainGeo.dispose();
    this.rainMat.dispose();
  }
}
