import * as THREE from 'three';
import type { OrbitalParameters } from '../types';

const _tempEuler = new THREE.Euler();
const _tempQuat = new THREE.Quaternion();

/**
 * Computes exact 3D Keplerian orbital position given orbital elements and mean anomaly M.
 * Solves Kepler's equation E - e*sin(E) = M via 4 Newton-Raphson iterations.
 */
export function computeKeplerianPosition(
  orbit: OrbitalParameters,
  meanAnomaly: number,
  out: THREE.Vector3
): THREE.Vector3 {
  if (orbit.semiMajorAxis <= 0.0001) {
    return out.set(0, 0, 0);
  }

  const a = orbit.semiMajorAxis;
  const e = orbit.eccentricity;

  // Solve Kepler's equation for Eccentric Anomaly E
  let E = meanAnomaly;
  for (let i = 0; i < 4; i++) {
    E = E - (E - e * Math.sin(E) - meanAnomaly) / (1.0 - e * Math.cos(E));
  }

  // Orbital plane coordinates (focus at origin)
  const xOrb = a * (Math.cos(E) - e);
  const zOrb = a * Math.sqrt(Math.max(0, 1.0 - e * e)) * Math.sin(E);

  out.set(xOrb, 0, zOrb);

  // Apply inclination & longitude of ascending node
  const incRad = THREE.MathUtils.degToRad(orbit.inclinationDeg);
  const nodeRad = THREE.MathUtils.degToRad(orbit.ascendingNodeDeg);
  _tempEuler.set(incRad, nodeRad, 0, 'YXZ');
  _tempQuat.setFromEuler(_tempEuler);
  out.applyQuaternion(_tempQuat);

  return out;
}

export class OrbitalTrail {
  public readonly group = new THREE.Group();
  private readonly orbitGuide: THREE.LineLoop;
  private readonly wakeLine: THREE.Line;
  private readonly wakePositions: Float32Array;
  private readonly wakeColors: Float32Array;
  private readonly baseColor: THREE.Color;
  private readonly wakeSegments = 96;
  private readonly orbit: OrbitalParameters;
  private readonly isHiddenBody: boolean;

  constructor(orbit: OrbitalParameters, accentHex: string, isHiddenBody = false) {
    this.orbit = orbit;
    this.isHiddenBody = isHiddenBody;
    this.baseColor = new THREE.Color(accentHex);

    // 1. Full Keplerian Elliptical Orbit Guide
    const guidePoints = 256;
    const guidePositions = new Float32Array(guidePoints * 3);
    const v = new THREE.Vector3();
    for (let i = 0; i < guidePoints; i++) {
      const m = (i / guidePoints) * Math.PI * 2;
      computeKeplerianPosition(orbit, m, v);
      guidePositions[i * 3] = v.x;
      guidePositions[i * 3 + 1] = v.y;
      guidePositions[i * 3 + 2] = v.z;
    }

    const guideGeo = new THREE.BufferGeometry();
    guideGeo.setAttribute('position', new THREE.BufferAttribute(guidePositions, 3));
    const guideMat = new THREE.LineBasicMaterial({
      color: this.baseColor,
      transparent: true,
      opacity: isHiddenBody ? 0.0 : 0.14,
      depthWrite: false,
    });
    this.orbitGuide = new THREE.LineLoop(guideGeo, guideMat);
    this.group.add(this.orbitGuide);

    // 2. Dynamic Luminous Orbital Wake Arc trailing behind the planet
    this.wakePositions = new Float32Array(this.wakeSegments * 3);
    this.wakeColors = new Float32Array(this.wakeSegments * 3);

    const wakeGeo = new THREE.BufferGeometry();
    wakeGeo.setAttribute('position', new THREE.BufferAttribute(this.wakePositions, 3));
    wakeGeo.setAttribute('color', new THREE.BufferAttribute(this.wakeColors, 3));

    const wakeMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: isHiddenBody ? 0.0 : 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.wakeLine = new THREE.Line(wakeGeo, wakeMat);
    this.wakeLine.frustumCulled = false;
    this.group.add(this.wakeLine);
  }

  /**
   * Updates the trailing wake arc analytically behind the current meanAnomaly so it stays
   * silky smooth at any simulation speed (0.1x to 12x) or instant eclipse jump!
   */
  public update(currentMeanAnomaly: number, isSelected: boolean, isHovered: boolean, unlocked: boolean, showGuides: boolean): void {
    const visible = !this.isHiddenBody || unlocked;
    const guideMat = this.orbitGuide.material as THREE.LineBasicMaterial;
    const wakeMat = this.wakeLine.material as THREE.LineBasicMaterial;

    if (!visible) {
      guideMat.opacity = 0.0;
      wakeMat.opacity = 0.0;
      return;
    }

    const targetGuideOpacity = !showGuides
      ? 0.0
      : isSelected
        ? 0.42
        : isHovered
          ? 0.28
          : 0.11;
    guideMat.opacity = THREE.MathUtils.lerp(guideMat.opacity, targetGuideOpacity, 0.15);
    wakeMat.opacity = showGuides ? (isSelected ? 0.95 : 0.72) : 0.35;

    const arcLengthRad = 0.92; // ~53 deg luminous trailing arc
    const temp = new THREE.Vector3();

    for (let i = 0; i < this.wakeSegments; i++) {
      const t = i / (this.wakeSegments - 1); // 0 = tail, 1 = head at planet
      const anomaly = currentMeanAnomaly - (1.0 - t) * arcLengthRad;
      computeKeplerianPosition(this.orbit, anomaly, temp);

      this.wakePositions[i * 3] = temp.x;
      this.wakePositions[i * 3 + 1] = temp.y;
      this.wakePositions[i * 3 + 2] = temp.z;

      const intensity = Math.pow(t, 2.4);
      this.wakeColors[i * 3] = this.baseColor.r * intensity;
      this.wakeColors[i * 3 + 1] = this.baseColor.g * intensity;
      this.wakeColors[i * 3 + 2] = this.baseColor.b * intensity;
    }

    this.wakeLine.geometry.attributes.position.needsUpdate = true;
    this.wakeLine.geometry.attributes.color.needsUpdate = true;
  }
}
