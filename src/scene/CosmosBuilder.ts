import * as THREE from 'three';
import { CONSTELLATION_CATALOG, HOST_STAR_DIRECTION } from '../data/celestialBodies';
import {
  NEBULA_SKY_FRAGMENT,
  NEBULA_SKY_VERTEX,
  SOLAR_CORONA_FRAGMENT,
  SOLAR_CORONA_VERTEX,
  STARFIELD_FRAGMENT,
  STARFIELD_VERTEX,
} from '../shaders/cosmosShaders';

export class CosmosBuilder {
  public readonly group = new THREE.Group();
  public readonly sunDirection = new THREE.Vector3(
    HOST_STAR_DIRECTION.x,
    HOST_STAR_DIRECTION.y,
    HOST_STAR_DIRECTION.z
  ).normalize();

  private nebulaMaterial: THREE.ShaderMaterial;
  private starMaterial: THREE.ShaderMaterial;
  private solarCoronaMaterial: THREE.ShaderMaterial;
  private constellationLines: THREE.LineSegments;

  private prevCameraPos = new THREE.Vector3();
  private smoothedDelta = new THREE.Vector3();
  private initializedCam = false;

  constructor(pixelRatio: number) {
    // 1. Deep-Space Galactic Nebula Sky Dome
    const skyGeo = new THREE.SphereGeometry(720, 48, 32);
    this.nebulaMaterial = new THREE.ShaderMaterial({
      vertexShader: NEBULA_SKY_VERTEX,
      fragmentShader: NEBULA_SKY_FRAGMENT,
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uSunDir: { value: this.sunDirection.clone() },
      },
    });
    const skyMesh = new THREE.Mesh(skyGeo, this.nebulaMaterial);
    skyMesh.renderOrder = -20;
    this.group.add(skyMesh);

    // 2. Multi-Layer Planckian Starfield with Velocity Parallax
    const starCount = 5600;
    const positions = new Float32Array(starCount * 3);
    const sizes = new Float32Array(starCount);
    const phases = new Float32Array(starCount);
    const colors = new Float32Array(starCount * 3);
    const layers = new Float32Array(starCount);

    // Planckian stellar spectral colors (O/B ice-blue, A white, F ivory, G/K gold, M warm ember)
    const spectralPalette = [
      new THREE.Color('#9ad7f5'),
      new THREE.Color('#cae6f7'),
      new THREE.Color('#f2f5f8'),
      new THREE.Color('#f7ebd2'),
      new THREE.Color('#f2cb8f'),
      new THREE.Color('#e89e68'),
    ];

    const galacticNormal = new THREE.Vector3(0.28, 0.88, -0.38).normalize();
    const tempDir = new THREE.Vector3();

    // Deterministic PRNG so starfield is crisp and reproducible
    let seed = 42197;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    for (let i = 0; i < starCount; i++) {
      const layer = i < 1200 ? 0.85 : i < 3200 ? 0.45 : 0.12;
      const radius = 210 + (1.0 - layer) * 390 + rand() * 75;

      // Concentrate 45% of stars gently toward the inclined galactic plane
      const u = rand() * 2 - 1;
      const theta = rand() * Math.PI * 2;
      const sqrtOneMinusU2 = Math.sqrt(Math.max(0, 1 - u * u));
      tempDir.set(sqrtOneMinusU2 * Math.cos(theta), u, sqrtOneMinusU2 * Math.sin(theta));

      if (rand() < 0.46) {
        const proj = tempDir.dot(galacticNormal);
        tempDir.addScaledVector(galacticNormal, -proj * 0.76).normalize();
      }

      positions[i * 3] = tempDir.x * radius;
      positions[i * 3 + 1] = tempDir.y * radius;
      positions[i * 3 + 2] = tempDir.z * radius;

      const magRoll = Math.pow(rand(), 2.8);
      sizes[i] = 0.85 + magRoll * 3.8;
      phases[i] = rand();
      layers[i] = layer;

      const cIdx = Math.min(
        spectralPalette.length - 1,
        Math.floor(Math.pow(rand(), 1.15) * spectralPalette.length)
      );
      const col = spectralPalette[cIdx];
      colors[i * 3] = col.r;
      colors[i * 3 + 1] = col.g;
      colors[i * 3 + 2] = col.b;
    }

    // Also inject our named Constellation Catalog stars as bright landmark stars
    let writeIdx = 0;
    for (const fig of CONSTELLATION_CATALOG) {
      for (const s of fig.stars) {
        if (writeIdx >= 60) break;
        const ra = THREE.MathUtils.degToRad(s.raDeg);
        const dec = THREE.MathUtils.degToRad(s.decDeg);
        const r = 560;
        positions[writeIdx * 3] = r * Math.cos(dec) * Math.cos(ra);
        positions[writeIdx * 3 + 1] = r * Math.sin(dec);
        positions[writeIdx * 3 + 2] = r * Math.cos(dec) * Math.sin(ra);
        sizes[writeIdx] = Math.max(2.9, 5.1 - s.magnitude);
        phases[writeIdx] = 0.25;
        layers[writeIdx] = 0.05;
        const c = new THREE.Color(s.color);
        colors[writeIdx * 3] = c.r * 1.25;
        colors[writeIdx * 3 + 1] = c.g * 1.25;
        colors[writeIdx * 3 + 2] = c.b * 1.25;
        writeIdx++;
      }
    }

    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    starGeo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    starGeo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    starGeo.setAttribute('aStarColor', new THREE.BufferAttribute(colors, 3));
    starGeo.setAttribute('aLayer', new THREE.BufferAttribute(layers, 1));

    this.starMaterial = new THREE.ShaderMaterial({
      vertexShader: STARFIELD_VERTEX,
      fragmentShader: STARFIELD_FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: pixelRatio },
        uCameraDelta: { value: new THREE.Vector3() },
        uWarpFactor: { value: 0 },
      },
    });

    const stars = new THREE.Points(starGeo, this.starMaterial);
    stars.frustumCulled = false;
    stars.renderOrder = -15;
    this.group.add(stars);

    // 3. Subtle 3D Celestial Sphere Constellation Lines
    const lineVerts: number[] = [];
    for (const fig of CONSTELLATION_CATALOG) {
      for (const [a, b] of fig.segments) {
        const sa = fig.stars[a];
        const sb = fig.stars[b];
        for (const st of [sa, sb]) {
          const ra = THREE.MathUtils.degToRad(st.raDeg);
          const dec = THREE.MathUtils.degToRad(st.decDeg);
          const r = 558;
          lineVerts.push(
            r * Math.cos(dec) * Math.cos(ra),
            r * Math.sin(dec),
            r * Math.cos(dec) * Math.sin(ra)
          );
        }
      }
    }
    const constGeo = new THREE.BufferGeometry();
    constGeo.setAttribute('position', new THREE.Float32BufferAttribute(lineVerts, 3));
    const constMat = new THREE.LineBasicMaterial({
      color: 0x78c6d8,
      transparent: true,
      opacity: 0.13,
      depthWrite: false,
    });
    this.constellationLines = new THREE.LineSegments(constGeo, constMat);
    this.constellationLines.renderOrder = -14;
    this.group.add(this.constellationLines);

    // 4. Distant Host Star Solaris K-IV Billboard & Illumination
    const coronaPlane = new THREE.PlaneGeometry(92, 92);
    this.solarCoronaMaterial = new THREE.ShaderMaterial({
      vertexShader: SOLAR_CORONA_VERTEX,
      fragmentShader: SOLAR_CORONA_FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
      },
    });
    const solarMesh = new THREE.Mesh(coronaPlane, this.solarCoronaMaterial);
    solarMesh.position.copy(this.sunDirection).multiplyScalar(470);
    solarMesh.frustumCulled = false;
    solarMesh.renderOrder = -10;
    this.group.add(solarMesh);

    // Scene lighting for physical/standard auxiliary elements (armillary gimbals, asteroid shards, moons)
    const dirLight = new THREE.DirectionalLight(0xfff1dc, 2.6);
    dirLight.position.copy(this.sunDirection).multiplyScalar(220);
    this.group.add(dirLight);

    const hemiLight = new THREE.HemisphereLight(0x5288a8, 0x0b101c, 0.34);
    this.group.add(hemiLight);
  }

  public setConstellationsVisible(visible: boolean): void {
    const mat = this.constellationLines.material as THREE.LineBasicMaterial;
    mat.opacity = visible ? 0.22 : 0.0;
  }

  public update(elapsedTime: number, cameraPosition: THREE.Vector3, pixelRatio: number, dt: number): void {
    this.nebulaMaterial.uniforms.uTime.value = elapsedTime;
    this.starMaterial.uniforms.uTime.value = elapsedTime;
    this.starMaterial.uniforms.uPixelRatio.value = pixelRatio;
    this.solarCoronaMaterial.uniforms.uTime.value = elapsedTime;

    if (!this.initializedCam) {
      this.prevCameraPos.copy(cameraPosition);
      this.initializedCam = true;
    }

    // Compute subtle camera velocity & parallax offset
    const frameMove = cameraPosition.clone().sub(this.prevCameraPos);
    this.prevCameraPos.copy(cameraPosition);

    const safeDt = Math.max(0.001, dt);
    const speed = frameMove.length() / safeDt;
    const warpTarget = Math.min(1.0, speed / 95.0);

    // Smooth parallax displacement relative to system origin, clamped so stars never clip
    const targetOffset = cameraPosition.clone().multiplyScalar(0.18).clampLength(0, 28);
    this.smoothedDelta.lerp(targetOffset, 1.0 - Math.exp(-6.0 * safeDt));

    this.starMaterial.uniforms.uCameraDelta.value.copy(this.smoothedDelta);
    const currentWarp = this.starMaterial.uniforms.uWarpFactor.value as number;
    this.starMaterial.uniforms.uWarpFactor.value = THREE.MathUtils.lerp(
      currentWarp,
      warpTarget,
      1.0 - Math.exp(-8.0 * safeDt)
    );
  }
}
