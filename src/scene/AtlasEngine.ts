import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

import { CELESTIAL_BODIES } from '../data/celestialBodies';
import type {
  CelestialBodyData,
  ProjectedBodyLabel,
  SimulationStateSnapshot,
} from '../types';
import { CosmosBuilder } from './CosmosBuilder';
import {
  createCelestialBody,
  type CelestialBodyInstance,
} from './CelestialFactory';
import { computeKeplerianPosition } from './OrbitalTrail';
import { CameraRig } from './CameraRig';
import { CosmicAudio } from '../audio/CosmicAudio';

export interface AtlasEngineCallbacks {
  onStateChange: (snapshot: SimulationStateSnapshot) => void;
  onLabelsUpdate: (labels: ProjectedBodyLabel[]) => void;
  onDiscovery: (body: CelestialBodyData, isEasterEgg: boolean) => void;
}

export class AtlasEngine {
  public readonly renderer: THREE.WebGLRenderer;
  public readonly scene: THREE.Scene;
  public readonly cameraRig: CameraRig;
  public readonly cosmos: CosmosBuilder;
  public readonly audio = new CosmicAudio();

  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private usePostProcessing = true;

  private readonly bodies: CelestialBodyInstance[] = [];
  private readonly bodyMap = new Map<string, CelestialBodyInstance>();
  private readonly pickMeshes: THREE.Object3D[] = [];

  private readonly callbacks: AtlasEngineCallbacks;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();
  private pointerDownPos = { x: 0, y: 0, time: 0 };

  private selectedBodyId: string | null = 'aurelia-prime';
  private hoveredBodyId: string | null = null;
  private isPaused = false;
  private timeScale = 1.0;
  private showOrbits = true;
  private easterEggUnlocked = false;
  private readonly discoveredIds = new Set<string>(['aurelia-prime']);

  private elapsedRealTime = 0;
  private simulationTime = 0;
  private isEclipseActive = false;
  private maxEclipseFactor = 0;
  private rafId = 0;
  private lastFrameTime = performance.now();

  private readonly tempVecA = new THREE.Vector3();
  private readonly tempVecB = new THREE.Vector3();
  private readonly tempDummy = new THREE.Object3D();

  constructor(canvas: HTMLCanvasElement, callbacks: AtlasEngineCallbacks) {
    this.callbacks = callbacks;

    const width = window.innerWidth;
    const height = window.innerHeight;
    const isMobile = width < 768 || navigator.maxTouchPoints > 1;
    const pixelRatio = Math.min(window.devicePixelRatio || 1, isMobile ? 1.65 : 2.0);

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
      stencil: false,
    });
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(width, height);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.cameraRig = new CameraRig(canvas, width / Math.max(1, height));
    this.cosmos = new CosmosBuilder(pixelRatio);
    this.scene.add(this.cosmos.group);

    // Build all celestial bodies & trails
    for (const data of CELESTIAL_BODIES) {
      const instance = createCelestialBody(data, this.cosmos.sunDirection, pixelRatio);
      this.bodies.push(instance);
      this.bodyMap.set(data.id, instance);
      this.pickMeshes.push(instance.pickMesh);
      this.scene.add(instance.rootGroup);
      if (instance.trail) {
        this.scene.add(instance.trail.group);
      }
    }

    // Set initial orbital positions before first render
    this.updateOrbitalPositions(0, 0);

    // Setup subtle HDR Bloom Post-Processing with graceful fallback
    this.setupPostProcessing(width, height, pixelRatio);

    // Attach pointer & resize listeners
    this.bindEvents(canvas);

    // Trigger gentle initial scan on Aurelia Prime
    const primary = this.bodyMap.get('aurelia-prime');
    if (primary) {
      this.triggerBodyScan(primary);
    }

    this.emitState();
  }

  private setupPostProcessing(width: number, height: number, pixelRatio: number): void {
    try {
      const gl = this.renderer.getContext();
      const isWebGL2 = this.renderer.capabilities.isWebGL2;
      const hasHalfFloat =
        isWebGL2 && Boolean(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));

      const rtOptions: THREE.RenderTargetOptions = {
        type: hasHalfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType,
        samples: isWebGL2 ? 4 : 0,
      };

      const renderTarget = new THREE.WebGLRenderTarget(
        Math.max(1, Math.floor(width * pixelRatio)),
        Math.max(1, Math.floor(height * pixelRatio)),
        rtOptions
      );

      this.composer = new EffectComposer(this.renderer, renderTarget);
      const renderPass = new RenderPass(this.scene, this.cameraRig.camera);
      this.composer.addPass(renderPass);

      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(Math.max(1, Math.floor(width * 0.5)), Math.max(1, Math.floor(height * 0.5))),
        0.38, // restrained studio bloom strength
        0.58, // smooth radius
        0.84  // high luminance threshold so only stars, corona & magma fissures bloom
      );
      this.composer.addPass(this.bloomPass);

      const outputPass = new OutputPass();
      this.composer.addPass(outputPass);
      this.usePostProcessing = true;
    } catch {
      this.usePostProcessing = false;
      this.composer = null;
    }
  }

  private bindEvents(canvas: HTMLCanvasElement): void {
    canvas.addEventListener('pointerdown', (e: PointerEvent) => {
      this.pointerDownPos = {
        x: e.clientX,
        y: e.clientY,
        time: performance.now(),
      };
    });

    canvas.addEventListener('pointermove', (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      this.updatePointerNdc(e.clientX, e.clientY);
      this.raycaster.setFromCamera(this.pointerNdc, this.cameraRig.camera);
      const hits = this.raycaster.intersectObjects(this.pickMeshes, false);
      const nextHover = hits.length > 0 ? (hits[0].object.userData.bodyId as string) : null;
      if (nextHover !== this.hoveredBodyId) {
        this.hoveredBodyId = nextHover;
        canvas.style.cursor = nextHover ? 'pointer' : 'grab';
        this.emitState();
      }
    });

    canvas.addEventListener('pointerup', (e: PointerEvent) => {
      const dx = e.clientX - this.pointerDownPos.x;
      const dy = e.clientY - this.pointerDownPos.y;
      const dist = Math.hypot(dx, dy);
      const elapsed = performance.now() - this.pointerDownPos.time;

      // Distinguish crisp tap/click from camera orbit drag!
      if (dist < 7 && elapsed < 600) {
        this.handleCanvasTap(e.clientX, e.clientY);
      }
    });

    window.addEventListener('resize', this.handleResize);
  }

  private updatePointerNdc(clientX: number, clientY: number): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.x = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
  }

  private handleCanvasTap(clientX: number, clientY: number): void {
    this.updatePointerNdc(clientX, clientY);
    this.raycaster.setFromCamera(this.pointerNdc, this.cameraRig.camera);
    const hits = this.raycaster.intersectObjects(this.pickMeshes, false);

    if (hits.length > 0) {
      const bodyId = hits[0].object.userData.bodyId as string;
      if (bodyId) {
        this.selectBody(bodyId);
      }
    }
  }

  public start(): void {
    this.lastFrameTime = performance.now();
    const tick = (now: number) => {
      this.rafId = requestAnimationFrame(tick);
      const rawDt = (now - this.lastFrameTime) / 1000;
      this.lastFrameTime = now;
      const dt = Math.min(0.06, Math.max(0.001, rawDt));
      this.step(dt);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    this.renderer.dispose();
  }

  private handleResize = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const isMobile = w < 768 || navigator.maxTouchPoints > 1;
    const pr = Math.min(window.devicePixelRatio || 1, isMobile ? 1.65 : 2.0);

    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h);
    this.cameraRig.resize(w / Math.max(1, h));

    if (this.composer && this.bloomPass) {
      this.composer.setSize(w, h);
      this.bloomPass.resolution.set(Math.max(1, Math.floor(w * 0.5)), Math.max(1, Math.floor(h * 0.5)));
    }
  };

  public selectBody(bodyId: string, lowOrbit = false): void {
    const instance = this.bodyMap.get(bodyId);
    if (!instance) return;

    const wasEasterEggLocked = Boolean(instance.data.isHiddenEasterEgg && !this.easterEggUnlocked);
    if (instance.data.isHiddenEasterEgg) {
      this.easterEggUnlocked = true;
    }

    const isFirstDiscovery = !this.discoveredIds.has(bodyId);
    this.discoveredIds.add(bodyId);

    this.selectedBodyId = bodyId;
    this.triggerBodyScan(instance);
    this.cameraRig.focusOnBody(instance, this.cosmos.sunDirection, lowOrbit);

    const idx = CELESTIAL_BODIES.findIndex((b) => b.id === bodyId);
    if (isFirstDiscovery || wasEasterEggLocked) {
      this.audio.playDiscoveryChord();
      this.callbacks.onDiscovery(instance.data, Boolean(instance.data.isHiddenEasterEgg));
    } else {
      this.audio.playSelectTone(Math.max(0, idx));
    }

    this.emitState();
  }

  public navigateRelative(direction: 1 | -1): void {
    const visibleBodies = this.getNavigableBodies();
    if (visibleBodies.length === 0) return;
    const currentIndex = visibleBodies.findIndex((b) => b.data.id === this.selectedBodyId);
    const nextIndex =
      currentIndex < 0
        ? 0
        : (currentIndex + direction + visibleBodies.length) % visibleBodies.length;
    this.selectBody(visibleBodies[nextIndex].data.id);
  }

  public resetCamera(): void {
    if (this.cameraRig.isCinematicActive()) {
      this.cameraRig.setCinematicMode(false, [], this.cosmos.sunDirection);
    }
    this.selectedBodyId = null;
    this.cameraRig.resetToOverview();
    this.audio.playSelectTone(0);
    this.emitState();
  }

  public togglePause(): boolean {
    this.isPaused = !this.isPaused;
    this.emitState();
    return this.isPaused;
  }

  public setTimeScale(scale: number): void {
    this.timeScale = THREE.MathUtils.clamp(scale, 0.1, 15.0);
    this.emitState();
  }

  public toggleOrbits(): boolean {
    this.showOrbits = !this.showOrbits;
    this.cosmos.setConstellationsVisible(this.showOrbits);
    this.emitState();
    return this.showOrbits;
  }

  public toggleCinematicMode(): boolean {
    const next = !this.cameraRig.isCinematicActive();
    const tourBodies = this.getNavigableBodies();
    this.cameraRig.setCinematicMode(next, tourBodies, this.cosmos.sunDirection, (body) => {
      this.selectedBodyId = body.data.id;
      this.discoveredIds.add(body.data.id);
      this.triggerBodyScan(body);
      this.emitState();
    });
    this.emitState();
    return next;
  }

  /**
   * Aligns inner satellite Pyrrhus & Thalassa along the Solaris K-IV light vector
   * to cast a dramatic live double solar-transit shadow onto Aurelia Prime!
   */
  public triggerSolarEclipse(): void {
    const primary = this.bodyMap.get('aurelia-prime');
    const pyrrhus = this.bodyMap.get('pyrrhus');
    const thalassa = this.bodyMap.get('thalassa');
    if (!primary || !pyrrhus || !thalassa) return;

    // Search meanAnomaly [0..2PI] that maximizes alignment with sunDirection
    for (const moon of [pyrrhus, thalassa]) {
      let bestM = 0;
      let bestDot = -2;
      for (let i = 0; i < 360; i++) {
        const m = (i / 360) * Math.PI * 2;
        computeKeplerianPosition(moon.data.orbit, m, this.tempVecA);
        this.tempVecA.normalize();
        const d = this.tempVecA.dot(this.cosmos.sunDirection);
        if (d > bestDot) {
          bestDot = d;
          bestM = m;
        }
      }
      // Offset Thalassa slightly so both distinct umbral shadows are visible side-by-side
      moon.meanAnomaly = moon === thalassa ? bestM + 0.09 : bestM - 0.025;
    }

    // Slow down orbital motion slightly so user can admire the moving umbral transit
    if (this.timeScale > 1.0) {
      this.timeScale = 0.4;
    }
    this.isPaused = false;
    this.selectedBodyId = 'aurelia-prime';
    this.updateOrbitalPositions(0, 0);
    this.cameraRig.frameEclipseAlignment(primary, pyrrhus, this.cosmos.sunDirection);
    this.audio.playDiscoveryChord();
    this.emitState();
  }

  public unlockAndFocusEasterEgg(): void {
    this.selectBody('omega-9');
  }

  public zoomFocusedLowOrbit(): void {
    if (!this.selectedBodyId) return;
    this.selectBody(this.selectedBodyId, true);
  }

  public getLiveBodyPositions(): Array<{
    data: CelestialBodyData;
    x: number;
    y: number;
    z: number;
    meanAnomaly: number;
    isSelected: boolean;
    isDiscovered: boolean;
  }> {
    return this.bodies.map((b) => ({
      data: b.data,
      x: b.rootGroup.position.x,
      y: b.rootGroup.position.y,
      z: b.rootGroup.position.z,
      meanAnomaly: b.meanAnomaly,
      isSelected: b.data.id === this.selectedBodyId,
      isDiscovered: this.discoveredIds.has(b.data.id),
    }));
  }

  private getNavigableBodies(): CelestialBodyInstance[] {
    return this.bodies.filter((b) => !b.data.isHiddenEasterEgg || this.easterEggUnlocked);
  }

  private triggerBodyScan(instance: CelestialBodyInstance): void {
    instance.scanProgress = 0.002;
    instance.isScanning = true;
  }

  private step(dt: number): void {
    this.elapsedRealTime += dt;
    const simDt = this.isPaused ? 0 : dt * this.timeScale;
    this.simulationTime += simDt;

    this.updateOrbitalPositions(dt, simDt);

    const tourBodies = this.getNavigableBodies();
    this.cameraRig.update(dt, tourBodies, this.cosmos.sunDirection, (nextBody) => {
      this.selectedBodyId = nextBody.data.id;
      this.discoveredIds.add(nextBody.data.id);
      this.triggerBodyScan(nextBody);
      this.emitState();
    });

    this.cosmos.update(
      this.elapsedRealTime,
      this.cameraRig.camera.position,
      this.renderer.getPixelRatio(),
      dt
    );

    this.projectSpatialLabels();

    // Render scene
    if (this.usePostProcessing && this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.cameraRig.camera);
    }
  }

  private updateOrbitalPositions(realDt: number, simDt: number): void {
    const primary = this.bodyMap.get('aurelia-prime');
    const sunDir = this.cosmos.sunDirection;
    const pr = this.renderer.getPixelRatio();

    let frameMaxEclipse = 0;

    for (const b of this.bodies) {
      // Advance orbital anomaly
      if (!b.data.isCentral && b.data.orbit.semiMajorAxis > 0) {
        b.meanAnomaly = (b.meanAnomaly + b.data.orbit.angularSpeed * simDt) % (Math.PI * 2);
        computeKeplerianPosition(b.data.orbit, b.meanAnomaly, b.rootGroup.position);
      }

      // Advance axial spin (pauses cleanly when orbital motion is paused, except subtle shader time)
      b.spinGroup.rotation.y += b.data.orbit.rotationSpeed * simDt;
      if (b.cloudMesh) {
        b.cloudMesh.rotation.y += b.data.orbit.rotationSpeed * 1.28 * simDt;
      }
      if (b.ringParticles) {
        b.ringParticles.rotation.y += 0.045 * simDt;
      }

      // Advance Shepherd Moon Nyx
      if (b.subMoonPivot && b.data.subMoon) {
        b.subMoonPivot.rotation.y += b.data.subMoon.orbitSpeed * simDt;
      }

      // Advance Caelum-7 instanced crystalline asteroid swarm
      if (b.debrisInstanced && b.debrisSeeds) {
        const count = b.debrisInstanced.count;
        for (let i = 0; i < count; i++) {
          const baseAngle = b.debrisSeeds[i * 4] + this.simulationTime * (0.14 + (i % 7) * 0.015);
          const dist = b.debrisSeeds[i * 4 + 1];
          const yOff = b.debrisSeeds[i * 4 + 2];
          const sc = b.debrisSeeds[i * 4 + 3];

          this.tempDummy.position.set(
            Math.cos(baseAngle) * dist,
            yOff + Math.sin(baseAngle * 2.0 + i) * 0.08,
            Math.sin(baseAngle) * dist
          );
          this.tempDummy.rotation.set(
            i * 0.7 + this.simulationTime * 0.35,
            i * 1.1 - this.simulationTime * 0.25,
            i * 0.4
          );
          this.tempDummy.scale.set(sc, sc * 0.7, sc * 1.15);
          this.tempDummy.updateMatrix();
          b.debrisInstanced.setMatrixAt(i, this.tempDummy.matrix);
        }
        b.debrisInstanced.instanceMatrix.needsUpdate = true;
      }

      // Advance Relic Omega-9 counter-rotating armillary gimbals & pulsing beacon
      if (b.gimbals) {
        const t = this.elapsedRealTime;
        b.gimbals[0].rotation.x = t * 0.62;
        b.gimbals[0].rotation.y = t * 0.41;
        b.gimbals[1].rotation.y = -t * 0.38;
        b.gimbals[1].rotation.z = t * 0.29;
        b.gimbals[2].rotation.x = -t * 0.19;
        b.gimbals[2].rotation.z = -t * 0.24;
      }
      if (b.beaconSprite) {
        const bMat = b.beaconSprite.material as THREE.PointsMaterial;
        const pulse = 0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.sin(this.elapsedRealTime * 2.4), 3.0);
        const camDist = this.cameraRig.camera.position.distanceTo(b.rootGroup.position);
        // Fade beacon out when camera is right next to Omega-9 so gimbals take center stage
        const farFade = THREE.MathUtils.smoothstep(camDist, 10, 28);
        bMat.opacity = pulse * farFade * (this.easterEggUnlocked ? 0.55 : 0.88);
      }

      // Advance discovery cartographic scan wave
      if (b.isScanning) {
        b.scanProgress += realDt * 0.62;
        if (b.scanProgress >= 1.0) {
          b.scanProgress = 0.0;
          b.isScanning = false;
        }
      }

      // Compute lunar eclipse shadow when an orbiting moon passes behind Aurelia Prime!
      let lunarEclipse = 0;
      if (!b.data.isCentral && primary) {
        const pos = b.rootGroup.position;
        const proj = pos.dot(sunDir);
        if (proj < 0) {
          this.tempVecA.copy(pos).addScaledVector(sunDir, -proj);
          const perpDist = this.tempVecA.length();
          const rPrimary = primary.data.radius;
          lunarEclipse = 1.0 - THREE.MathUtils.smoothstep(perpDist, rPrimary * 0.85, rPrimary * 1.18);
          frameMaxEclipse = Math.max(frameMaxEclipse, lunarEclipse);
        }
      }
      b.eclipseShadow = lunarEclipse;

      // Update shader uniforms
      const shaderClock = this.isPaused ? this.simulationTime : this.elapsedRealTime;
      b.surfaceMaterial.uniforms.uTime.value = shaderClock;
      b.surfaceMaterial.uniforms.uScanProgress.value = b.scanProgress;
      b.surfaceMaterial.uniforms.uEclipseShadow.value = lunarEclipse;

      if (b.cloudMaterial) {
        b.cloudMaterial.uniforms.uTime.value = shaderClock;
        b.cloudMaterial.uniforms.uEclipseShadow.value = lunarEclipse;
      }
      if (b.atmosphereMaterial) {
        b.atmosphereMaterial.uniforms.uEclipseShadow.value = lunarEclipse;
      }
      if (b.ringMaterial) {
        b.ringMaterial.uniforms.uTime.value = shaderClock;
        b.ringMaterial.uniforms.uPlanetCenter.value.copy(b.rootGroup.position);
      }
      if (b.plumeMaterial) {
        b.plumeMaterial.uniforms.uTime.value = this.elapsedRealTime;
        b.plumeMaterial.uniforms.uPixelRatio.value = pr;
      }

      // Update Orbital Trail & Guide
      if (b.trail) {
        b.trail.update(
          b.meanAnomaly,
          b.data.id === this.selectedBodyId,
          b.data.id === this.hoveredBodyId,
          this.easterEggUnlocked,
          this.showOrbits
        );
      }
    }

    // Update Aurelia Prime's moon-transit eclipse uniforms & ring plane world normal
    if (primary) {
      primary.tiltGroup.updateWorldMatrix(true, false);
      this.tempVecB.set(0, 1, 0).applyQuaternion(
        primary.tiltGroup.getWorldQuaternion(new THREE.Quaternion())
      );
      primary.surfaceMaterial.uniforms.uRingNormal.value.copy(this.tempVecB);

      const moonPositions = primary.surfaceMaterial.uniforms.uMoonPositions.value as THREE.Vector3[];
      const moonRadii = primary.surfaceMaterial.uniforms.uMoonRadii.value as number[];

      const naturalMoons = this.bodies.filter((m) => !m.data.isCentral && !m.data.isHiddenEasterEgg);
      for (let i = 0; i < 5; i++) {
        if (i < naturalMoons.length) {
          const m = naturalMoons[i];
          moonPositions[i].copy(m.rootGroup.position);
          moonRadii[i] = m.data.radius;

          // Check if moon is casting a solar transit shadow onto Aurelia Prime!
          const proj = m.rootGroup.position.dot(sunDir);
          if (proj > 0) {
            this.tempVecA.copy(m.rootGroup.position).addScaledVector(sunDir, -proj);
            const axisDist = this.tempVecA.length();
            const transitFactor =
              1.0 -
              THREE.MathUtils.smoothstep(
                axisDist,
                primary.data.radius * 0.75,
                primary.data.radius + m.data.radius * 1.2
              );
            frameMaxEclipse = Math.max(frameMaxEclipse, transitFactor);
          }
        } else {
          moonRadii[i] = 0;
        }
      }
    }

    const prevEclipseActive = this.isEclipseActive;
    this.maxEclipseFactor = frameMaxEclipse;
    this.isEclipseActive = frameMaxEclipse > 0.18;
    if (prevEclipseActive !== this.isEclipseActive) {
      this.emitState();
    }
  }

  private projectSpatialLabels(): void {
    const cam = this.cameraRig.camera;
    const width = window.innerWidth;
    const height = window.innerHeight;
    const labels: ProjectedBodyLabel[] = [];

    for (const b of this.bodies) {
      const worldPos = this.tempVecA.copy(b.rootGroup.position);
      // Offset label slightly above the northern limb of the body
      worldPos.y += b.data.radius * 1.32 + 0.45;

      const dist = cam.position.distanceTo(b.rootGroup.position);
      const ndc = worldPos.clone().project(cam);
      const inFront = ndc.z > -1.0 && ndc.z < 1.0;

      const x = (ndc.x * 0.5 + 0.5) * width;
      const y = (-ndc.y * 0.5 + 0.5) * height;
      const onScreen = inFront && x > -60 && x < width + 60 && y > -40 && y < height + 40;

      labels.push({
        id: b.data.id,
        name: b.data.isHiddenEasterEgg && !this.easterEggUnlocked ? 'UNCATALOGED SIGNAL' : b.data.name,
        designation: b.data.science.designation,
        x,
        y,
        visible: onScreen && (!b.data.isHiddenEasterEgg || this.easterEggUnlocked || b.data.id === this.hoveredBodyId),
        distance: dist,
        isSelected: b.data.id === this.selectedBodyId,
        isHovered: b.data.id === this.hoveredBodyId,
        isDiscovered: this.discoveredIds.has(b.data.id),
        isHiddenEasterEgg: Boolean(b.data.isHiddenEasterEgg),
        accentColor: b.data.accentColor,
      });
    }

    this.callbacks.onLabelsUpdate(labels);
  }

  public getSnapshot(): SimulationStateSnapshot {
    const locked = this.cameraRig.getLockedBody();
    const anchor = locked ? locked.rootGroup.position : new THREE.Vector3();
    const camDist = this.cameraRig.camera.position.distanceTo(anchor);

    return {
      selectedBodyId: this.selectedBodyId,
      hoveredBodyId: this.hoveredBodyId,
      isPaused: this.isPaused,
      timeScale: this.timeScale,
      isCinematic: this.cameraRig.isCinematicActive(),
      showOrbits: this.showOrbits,
      isEclipseActive: this.isEclipseActive,
      eclipseFactor: this.maxEclipseFactor,
      simulationDays: this.simulationTime * 1.42,
      discoveredIds: Array.from(this.discoveredIds),
      totalDiscoverable: CELESTIAL_BODIES.length,
      easterEggUnlocked: this.easterEggUnlocked,
      cameraDistance: camDist,
      cinematicTargetName: locked ? locked.data.name : null,
    };
  }

  private emitState(): void {
    this.callbacks.onStateChange(this.getSnapshot());
  }
}
