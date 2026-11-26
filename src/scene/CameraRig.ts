import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { CelestialBodyInstance } from './CelestialFactory';

const OVERVIEW_POS = new THREE.Vector3(-30, 22, 60);
const OVERVIEW_TARGET = new THREE.Vector3(0, -0.4, 0);

export class CameraRig {
  public readonly camera: THREE.PerspectiveCamera;
  public readonly controls: OrbitControls;

  private lockedBody: CelestialBodyInstance | null = null;
  private lastLockedWorldPos = new THREE.Vector3();

  private isTransitioning = false;
  private transitionElapsed = 0;
  private transitionDuration = 1.15;
  private startCamPos = new THREE.Vector3();
  private startTarget = new THREE.Vector3();
  private desiredOffset = new THREE.Vector3();
  private staticGoalTarget = new THREE.Vector3();

  private isCinematic = false;
  private cinematicTimer = 0;
  private cinematicIndex = 0;
  private userInteracting = false;
  private dossierOpen = true;
  private currentOffsetPx = 0;

  constructor(canvas: HTMLCanvasElement, aspect: number) {
    this.camera = new THREE.PerspectiveCamera(44, aspect, 0.12, 1600);
    this.camera.position.copy(OVERVIEW_POS);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.target.copy(OVERVIEW_TARGET);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.rotateSpeed = 0.72;
    this.controls.zoomSpeed = 0.92;
    this.controls.panSpeed = 0.65;
    this.controls.minDistance = 2.4;
    this.controls.maxDistance = 260;
    this.controls.maxPolarAngle = Math.PI * 0.94;
    this.controls.minPolarAngle = Math.PI * 0.06;

    this.controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN,
    };

    this.controls.addEventListener('start', () => {
      this.userInteracting = true;
      if (this.isTransitioning) {
        this.isTransitioning = false;
        this.controls.enableDamping = true;
      }
    });

    this.controls.addEventListener('end', () => {
      this.userInteracting = false;
    });

    this.controls.update();
  }

  public setDossierOpen(open: boolean): void {
    this.dossierOpen = open;
  }

  public getLockedBody(): CelestialBodyInstance | null {
    return this.lockedBody;
  }

  public isCinematicActive(): boolean {
    return this.isCinematic;
  }

  public isInTransition(): boolean {
    return this.isTransitioning;
  }

  public focusOnBody(
    body: CelestialBodyInstance,
    sunDirection: THREE.Vector3,
    lowOrbit = false
  ): void {
    const bodyPos = new THREE.Vector3();
    body.rootGroup.getWorldPosition(bodyPos);

    this.lockedBody = body;
    this.lastLockedWorldPos.copy(bodyPos);

    const safeMin = Math.max(1.5, body.data.radius * 1.48);
    this.controls.minDistance = safeMin;

    // Frame the planet ~52 degrees off the sun vector so sunlit features & night glow both shine
    const up = new THREE.Vector3(0, 1, 0);
    const side = new THREE.Vector3().crossVectors(up, sunDirection).normalize();
    const viewDir = sunDirection
      .clone()
      .multiplyScalar(lowOrbit ? 0.38 : 0.60)
      .addScaledVector(side, lowOrbit ? 0.86 : 0.74)
      .addScaledVector(up, lowOrbit ? 0.18 : 0.28)
      .normalize();

    const mult = lowOrbit ? 2.15 : body.data.cameraDistanceMultiplier;
    const dist = Math.max(safeMin + 0.4, body.data.radius * mult);

    this.desiredOffset.copy(viewDir).multiplyScalar(dist);
    this.beginTransition(lowOrbit ? 0.95 : 1.15);
  }

  public resetToOverview(): void {
    this.lockedBody = null;
    this.controls.minDistance = 7.2;

    this.staticGoalTarget.copy(OVERVIEW_TARGET);
    this.desiredOffset.copy(OVERVIEW_POS).sub(OVERVIEW_TARGET);
    this.beginTransition(1.2);
  }

  public frameEclipseAlignment(
    primary: CelestialBodyInstance,
    _innerMoon: CelestialBodyInstance,
    sunDirection: THREE.Vector3
  ): void {
    this.lockedBody = primary;
    primary.rootGroup.getWorldPosition(this.lastLockedWorldPos);
    this.controls.minDistance = primary.data.radius * 1.55;

    // Frame from sunlit side slightly offset so transiting moons & their dark umbral shadows on Aurelia Prime are front-and-center
    const up = new THREE.Vector3(0, 1, 0);
    const side = new THREE.Vector3().crossVectors(up, sunDirection).normalize();
    this.desiredOffset
      .copy(sunDirection)
      .multiplyScalar(27.0)
      .addScaledVector(side, 7.5)
      .addScaledVector(up, 4.2);

    this.beginTransition(1.15);
  }

  private beginTransition(duration: number): void {
    this.startCamPos.copy(this.camera.position);
    this.startTarget.copy(this.controls.target);
    this.transitionElapsed = 0;
    this.transitionDuration = duration;
    this.isTransitioning = true;
    // Disable OrbitControls internal damping during deterministic flight so it never fights interpolation
    this.controls.enableDamping = false;
  }

  public setCinematicMode(
    enabled: boolean,
    tourBodies: CelestialBodyInstance[],
    sunDirection: THREE.Vector3,
    onTourSelect?: (body: CelestialBodyInstance) => void
  ): void {
    this.isCinematic = enabled;
    this.cinematicTimer = 0;
    if (enabled && tourBodies.length > 0) {
      const currentIdx = this.lockedBody
        ? tourBodies.findIndex((b) => b.data.id === this.lockedBody?.data.id)
        : -1;
      this.cinematicIndex = currentIdx >= 0 ? currentIdx : 0;
      const target = tourBodies[this.cinematicIndex];
      this.focusOnBody(target, sunDirection, false);
      onTourSelect?.(target);
    }
  }

  public resize(aspect: number): void {
    this.camera.aspect = aspect;
    this.applyOpticalOffset(true);
    this.camera.updateProjectionMatrix();
  }

  private applyOpticalOffset(immediate = false): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    // On wide desktop screens with Dossier open (and not in Cinematic Mode), shift optical center slightly left
    const targetShift =
      w > 1040 && this.dossierOpen && !this.isCinematic ? 175 : 0;

    if (immediate) {
      this.currentOffsetPx = targetShift;
    } else {
      this.currentOffsetPx = THREE.MathUtils.lerp(this.currentOffsetPx, targetShift, 0.14);
    }

    if (Math.abs(this.currentOffsetPx) > 0.5) {
      this.camera.setViewOffset(w, h, this.currentOffsetPx, 0, w, h);
    } else {
      this.camera.clearViewOffset();
    }
  }

  public update(
    dt: number,
    tourBodies: CelestialBodyInstance[],
    sunDirection: THREE.Vector3,
    onCinematicAdvance?: (body: CelestialBodyInstance) => void
  ): void {
    this.applyOpticalOffset(false);

    const currentAnchor = new THREE.Vector3();

    if (this.lockedBody) {
      this.lockedBody.rootGroup.getWorldPosition(currentAnchor);
      const bodyDelta = currentAnchor.clone().sub(this.lastLockedWorldPos);
      this.lastLockedWorldPos.copy(currentAnchor);

      if (!this.isTransitioning) {
        this.camera.position.add(bodyDelta);
        this.controls.target.add(bodyDelta);
      }
    } else {
      currentAnchor.copy(this.staticGoalTarget);
    }

    if (this.isTransitioning) {
      this.transitionElapsed += dt;
      const rawT = Math.min(1.0, this.transitionElapsed / this.transitionDuration);
      const ease = 1.0 - Math.pow(1.0 - rawT, 4.0);

      const goalPos = currentAnchor.clone().add(this.desiredOffset);
      this.camera.position.lerpVectors(this.startCamPos, goalPos, ease);
      this.controls.target.lerpVectors(this.startTarget, currentAnchor, ease);
      this.controls.update();

      if (rawT >= 1.0) {
        this.isTransitioning = false;
        this.controls.enableDamping = true;
      }
      return;
    }

    if (this.lockedBody && !this.userInteracting) {
      this.controls.target.lerp(currentAnchor, 1.0 - Math.exp(-6.0 * dt));
    }

    if (this.isCinematic && !this.userInteracting) {
      this.cinematicTimer += dt;

      const offset = this.camera.position.clone().sub(this.controls.target);
      offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), dt * 0.16);
      offset.y += Math.sin(this.cinematicTimer * 0.45) * dt * 0.3;
      this.camera.position.copy(this.controls.target).add(offset);

      if (this.cinematicTimer > 12.0 && tourBodies.length > 1) {
        this.cinematicTimer = 0;
        this.cinematicIndex = (this.cinematicIndex + 1) % tourBodies.length;
        const nextBody = tourBodies[this.cinematicIndex];
        this.focusOnBody(nextBody, sunDirection, false);
        onCinematicAdvance?.(nextBody);
      }
    }

    this.controls.update();
  }
}
