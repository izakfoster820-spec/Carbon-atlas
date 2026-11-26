import * as THREE from 'three';
import type { CelestialBodyData } from '../types';
import {
  ARID_FRAGMENT,
  ATMOSPHERE_FRAGMENT,
  ATMOSPHERE_VERTEX,
  CLOUD_LAYER_FRAGMENT,
  CRYO_FRAGMENT,
  CRYSTALLINE_FRAGMENT,
  CRYSTALLINE_SURFACE_VERTEX,
  GAS_GIANT_FRAGMENT,
  PLANET_SURFACE_VERTEX,
  RELIC_CORE_FRAGMENT,
  RING_FRAGMENT,
  RING_VERTEX,
  TERRESTRIAL_FRAGMENT,
  VOLCANIC_FRAGMENT,
} from '../shaders/planetShaders';
import { PLUME_FRAGMENT, PLUME_VERTEX } from '../shaders/cosmosShaders';
import { OrbitalTrail } from './OrbitalTrail';

export interface CelestialBodyInstance {
  data: CelestialBodyData;
  rootGroup: THREE.Group;
  tiltGroup: THREE.Group;
  spinGroup: THREE.Group;
  pickMesh: THREE.Mesh;
  surfaceMaterial: THREE.ShaderMaterial;
  cloudMesh?: THREE.Mesh;
  cloudMaterial?: THREE.ShaderMaterial;
  atmosphereMaterial?: THREE.ShaderMaterial;
  ringMaterial?: THREE.ShaderMaterial;
  ringNormalWorld: THREE.Vector3;
  plumeMaterial?: THREE.ShaderMaterial;
  debrisInstanced?: THREE.InstancedMesh;
  debrisSeeds?: Float32Array;
  ringParticles?: THREE.Points;
  subMoonPivot?: THREE.Group;
  subMoonMesh?: THREE.Mesh;
  gimbals?: THREE.Mesh[];
  beaconSprite?: THREE.Points;
  trail?: OrbitalTrail;
  meanAnomaly: number;
  scanProgress: number;
  isScanning: boolean;
  eclipseShadow: number;
}

export function createCelestialBody(
  data: CelestialBodyData,
  sunDirection: THREE.Vector3,
  pixelRatio: number
): CelestialBodyInstance {
  const rootGroup = new THREE.Group();
  rootGroup.name = `body-${data.id}`;

  const tiltGroup = new THREE.Group();
  tiltGroup.rotation.z = THREE.MathUtils.degToRad(data.orbit.axialTiltDeg);
  rootGroup.add(tiltGroup);

  const spinGroup = new THREE.Group();
  tiltGroup.add(spinGroup);

  // 1. Surface Geometry & Custom Archetype Shader
  const isPrimary = Boolean(data.isCentral);
  const segmentsW = isPrimary ? 96 : 72;
  const segmentsH = isPrimary ? 64 : 52;

  let surfaceGeo: THREE.BufferGeometry;
  if (data.archetype === 'crystalline-core') {
    surfaceGeo = new THREE.IcosahedronGeometry(data.radius, 5);
  } else if (data.archetype === 'precursor-relic') {
    surfaceGeo = new THREE.SphereGeometry(data.radius * 0.44, 56, 42);
  } else {
    surfaceGeo = new THREE.SphereGeometry(data.radius, segmentsW, segmentsH);
  }

  const moonPosUniform = [
    new THREE.Vector3(),
    new THREE.Vector3(),
    new THREE.Vector3(),
    new THREE.Vector3(),
    new THREE.Vector3(),
  ];
  const moonRadiiUniform = [0, 0, 0, 0, 0];

  let vertexShader = PLANET_SURFACE_VERTEX;
  let fragmentShader = TERRESTRIAL_FRAGMENT;

  switch (data.archetype) {
    case 'terrestrial-carbon':
      fragmentShader = TERRESTRIAL_FRAGMENT;
      break;
    case 'volcanic-magma':
      fragmentShader = VOLCANIC_FRAGMENT;
      break;
    case 'cryo-ocean':
      fragmentShader = CRYO_FRAGMENT;
      break;
    case 'arid-canyon':
      fragmentShader = ARID_FRAGMENT;
      break;
    case 'gas-giant':
      fragmentShader = GAS_GIANT_FRAGMENT;
      break;
    case 'crystalline-core':
      vertexShader = CRYSTALLINE_SURFACE_VERTEX;
      fragmentShader = CRYSTALLINE_FRAGMENT;
      break;
    case 'precursor-relic':
      fragmentShader = RELIC_CORE_FRAGMENT;
      break;
  }

  const surfaceUniforms: Record<string, THREE.IUniform> = {
    uTime: { value: 0 },
    uSunDir: { value: sunDirection.clone() },
    uScanProgress: { value: 0 },
    uEclipseShadow: { value: 0 },
  };

  if (data.archetype === 'terrestrial-carbon') {
    surfaceUniforms.uRingInner = { value: data.rings ? data.rings.innerRadius : 0 };
    surfaceUniforms.uRingOuter = { value: data.rings ? data.rings.outerRadius : 0 };
    surfaceUniforms.uRingNormal = { value: new THREE.Vector3(0, 1, 0) };
    surfaceUniforms.uMoonPositions = { value: moonPosUniform };
    surfaceUniforms.uMoonRadii = { value: moonRadiiUniform };
  }

  const surfaceMaterial = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: surfaceUniforms,
  });

  const surfaceMesh = new THREE.Mesh(surfaceGeo, surfaceMaterial);
  spinGroup.add(surfaceMesh);

  const instance: CelestialBodyInstance = {
    data,
    rootGroup,
    tiltGroup,
    spinGroup,
    pickMesh: surfaceMesh,
    surfaceMaterial,
    ringNormalWorld: new THREE.Vector3(0, 1, 0),
    meanAnomaly: data.orbit.initialPhase,
    scanProgress: 0,
    isScanning: false,
    eclipseShadow: 0,
  };

  // 2. Swirling Cloud Deck (Aurelia Prime & Solstice)
  if (data.hasClouds) {
    const cloudGeo = new THREE.SphereGeometry(data.radius * 1.016, 72, 48);
    const isArid = data.archetype === 'arid-canyon';
    const cloudMaterial = new THREE.ShaderMaterial({
      vertexShader: PLANET_SURFACE_VERTEX,
      fragmentShader: CLOUD_LAYER_FRAGMENT,
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uSunDir: { value: sunDirection.clone() },
        uCloudTint: {
          value: new THREE.Color(isArid ? '#f2d4ab' : '#eef5f9'),
        },
        uDensity: { value: isArid ? 0.36 : 0.72 },
        uEclipseShadow: { value: 0 },
      },
    });
    const cloudMesh = new THREE.Mesh(cloudGeo, cloudMaterial);
    cloudMesh.renderOrder = 2;
    tiltGroup.add(cloudMesh);
    instance.cloudMesh = cloudMesh;
    instance.cloudMaterial = cloudMaterial;
  }

  // 3. Rayleigh / Mie Atmospheric Scattering Rim Shell
  if (data.atmosphereIntensity > 0 && data.archetype !== 'precursor-relic') {
    const atmoGeo = new THREE.SphereGeometry(data.radius * 1.085, 64, 44);
    const atmosphereMaterial = new THREE.ShaderMaterial({
      vertexShader: ATMOSPHERE_VERTEX,
      fragmentShader: ATMOSPHERE_FRAGMENT,
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uSunDir: { value: sunDirection.clone() },
        uDayColor: { value: new THREE.Color(data.atmosphereColor) },
        uTwilightColor: { value: new THREE.Color(data.atmosphereTwilightColor) },
        uIntensity: { value: data.atmosphereIntensity },
        uEclipseShadow: { value: 0 },
      },
    });
    const atmoMesh = new THREE.Mesh(atmoGeo, atmosphereMaterial);
    atmoMesh.renderOrder = 3;
    tiltGroup.add(atmoMesh);
    instance.atmosphereMaterial = atmosphereMaterial;
  }

  // 4. Procedural Multi-Band Ring System + 3D Orbiting Ice/Carbon Ringlet Dust
  if (data.rings) {
    const ringGeo = new THREE.RingGeometry(
      data.rings.innerRadius,
      data.rings.outerRadius,
      180,
      24
    );
    const ringMaterial = new THREE.ShaderMaterial({
      vertexShader: RING_VERTEX,
      fragmentShader: RING_FRAGMENT,
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: false,
      uniforms: {
        uSunDir: { value: sunDirection.clone() },
        uPlanetCenter: { value: new THREE.Vector3() },
        uPlanetRadius: { value: data.radius },
        uInnerRadius: { value: data.rings.innerRadius },
        uOuterRadius: { value: data.rings.outerRadius },
        uColorInner: { value: new THREE.Color(data.rings.colorInner) },
        uColorOuter: { value: new THREE.Color(data.rings.colorOuter) },
        uOpacity: { value: data.rings.opacity },
        uTime: { value: 0 },
      },
    });

    const ringMesh = new THREE.Mesh(ringGeo, ringMaterial);
    ringMesh.rotation.x = -Math.PI / 2 + THREE.MathUtils.degToRad(data.rings.tiltAdjustDeg ?? 0);
    ringMesh.renderOrder = 4;
    tiltGroup.add(ringMesh);
    instance.ringMaterial = ringMaterial;

    // Add 520 sparkling 3D micro-moonlet grains inside primary ring plane
    if (isPrimary) {
      const grainCount = 520;
      const gPos = new Float32Array(grainCount * 3);
      for (let i = 0; i < grainCount; i++) {
        const angle = (i / grainCount) * Math.PI * 2 + Math.sin(i * 19.3) * 0.5;
        const u = (Math.sin(i * 73.1) * 0.5 + 0.5);
        // Avoid Cassini gap near u = 0.58
        const adjustedU = Math.abs(u - 0.58) < 0.035 ? u + 0.06 : u;
        const rad = THREE.MathUtils.lerp(
          data.rings.innerRadius + 0.25,
          data.rings.outerRadius - 0.25,
          Math.min(0.98, adjustedU)
        );
        gPos[i * 3] = Math.cos(angle) * rad;
        gPos[i * 3 + 1] = (Math.cos(i * 31.7) * 0.06);
        gPos[i * 3 + 2] = Math.sin(angle) * rad;
      }
      const gGeo = new THREE.BufferGeometry();
      gGeo.setAttribute('position', new THREE.BufferAttribute(gPos, 3));
      const gMat = new THREE.PointsMaterial({
        color: 0xf0dcc0,
        size: 0.085,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const ringParticles = new THREE.Points(gGeo, gMat);
      tiltGroup.add(ringParticles);
      instance.ringParticles = ringParticles;
    }
  }

  // 5. South-Polar Cryovolcanic Geyser Plumes (Thalassa)
  if (data.hasCryoPlumes) {
    const pCount = 260;
    const origins = new Float32Array(pCount * 3);
    const seeds = new Float32Array(pCount);
    const offsets = new Float32Array(pCount);
    const spreads = new Float32Array(pCount * 3);

    const vents = [
      new THREE.Vector3(0.12, -0.98, 0.14).normalize().multiplyScalar(data.radius * 0.99),
      new THREE.Vector3(-0.18, -0.97, -0.10).normalize().multiplyScalar(data.radius * 0.99),
      new THREE.Vector3(0.05, -0.99, -0.16).normalize().multiplyScalar(data.radius * 0.99),
    ];

    for (let i = 0; i < pCount; i++) {
      const vent = vents[i % vents.length];
      origins[i * 3] = vent.x;
      origins[i * 3 + 1] = vent.y;
      origins[i * 3 + 2] = vent.z;
      seeds[i] = ((i * 37) % 100) / 100;
      offsets[i] = i / pCount;
      const angle = i * 2.39996;
      const mag = 0.12 + (((i * 53) % 100) / 100) * 0.36;
      spreads[i * 3] = Math.cos(angle) * mag;
      spreads[i * 3 + 1] = -0.15;
      spreads[i * 3 + 2] = Math.sin(angle) * mag;
    }

    const plumeGeo = new THREE.BufferGeometry();
    plumeGeo.setAttribute('position', new THREE.BufferAttribute(origins, 3));
    plumeGeo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
    plumeGeo.setAttribute('aLifeOffset', new THREE.BufferAttribute(offsets, 1));
    plumeGeo.setAttribute('aSpread', new THREE.BufferAttribute(spreads, 3));

    const plumeMaterial = new THREE.ShaderMaterial({
      vertexShader: PLUME_VERTEX,
      fragmentShader: PLUME_FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: pixelRatio },
      },
    });

    const plumePoints = new THREE.Points(plumeGeo, plumeMaterial);
    plumePoints.renderOrder = 5;
    tiltGroup.add(plumePoints);
    instance.plumeMaterial = plumeMaterial;
  }

  // 6. Shepherd Sub-Moon (Vespera -> Nyx)
  if (data.subMoon) {
    const moonPivot = new THREE.Group();
    moonPivot.rotation.z = THREE.MathUtils.degToRad(data.subMoon.inclinationDeg);
    rootGroup.add(moonPivot);

    // Subtle circular orbit thread for Nyx
    const mPts: THREE.Vector3[] = [];
    for (let i = 0; i < 72; i++) {
      const a = (i / 72) * Math.PI * 2;
      mPts.push(new THREE.Vector3(Math.cos(a) * data.subMoon.orbitRadius, 0, Math.sin(a) * data.subMoon.orbitRadius));
    }
    const mLineGeo = new THREE.BufferGeometry().setFromPoints(mPts);
    const mLine = new THREE.LineLoop(
      mLineGeo,
      new THREE.LineBasicMaterial({ color: 0x9ab8c8, transparent: true, opacity: 0.18 })
    );
    moonPivot.add(mLine);

    const moonGeo = new THREE.IcosahedronGeometry(data.subMoon.radius, 3);
    const moonMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(data.subMoon.color),
      roughness: 0.88,
      metalness: 0.08,
    });
    const moonMesh = new THREE.Mesh(moonGeo, moonMat);
    moonMesh.position.set(data.subMoon.orbitRadius, 0, 0);
    moonPivot.add(moonMesh);

    instance.subMoonPivot = moonPivot;
    instance.subMoonMesh = moonMesh;
  }

  // 7. Instanced Crystalline Rubble Belt (Caelum-7)
  if (data.hasDebrisBelt) {
    const shardCount = 180;
    const shardGeo = new THREE.OctahedronGeometry(0.095, 0);
    const shardMat = new THREE.MeshStandardMaterial({
      color: 0xbfe2f0,
      roughness: 0.24,
      metalness: 0.65,
      flatShading: true,
    });
    const instanced = new THREE.InstancedMesh(shardGeo, shardMat, shardCount);
    const seeds = new Float32Array(shardCount * 4);
    const dummy = new THREE.Object3D();

    for (let i = 0; i < shardCount; i++) {
      const angle = (i / shardCount) * Math.PI * 2 + Math.sin(i * 12.7) * 0.25;
      const dist = data.radius * (1.75 + (((i * 29) % 100) / 100) * 1.45);
      const yOff = ((((i * 47) % 100) / 100) - 0.5) * 0.55;
      const scale = 0.45 + (((i * 83) % 100) / 100) * 1.25;

      seeds[i * 4] = angle;
      seeds[i * 4 + 1] = dist;
      seeds[i * 4 + 2] = yOff;
      seeds[i * 4 + 3] = scale;

      dummy.position.set(Math.cos(angle) * dist, yOff, Math.sin(angle) * dist);
      dummy.rotation.set(i * 0.7, i * 1.1, i * 0.4);
      dummy.scale.set(scale, scale * 0.7, scale * 1.15);
      dummy.updateMatrix();
      instanced.setMatrixAt(i, dummy.matrix);
    }

    tiltGroup.add(instanced);
    instance.debrisInstanced = instanced;
    instance.debrisSeeds = seeds;
  }

  // 8. Precursor Relic Omega-9 Counter-Rotating Armillary Gimbals & Deep-Sky Beacon (Easter Egg)
  if (data.archetype === 'precursor-relic') {
    const gimbalMat = new THREE.MeshStandardMaterial({
      color: 0xe6be7a,
      emissive: 0x3b280d,
      roughness: 0.26,
      metalness: 0.88,
    });
    const innerMat = new THREE.MeshStandardMaterial({
      color: 0x8fd2e6,
      emissive: 0x163847,
      roughness: 0.3,
      metalness: 0.82,
    });

    const g1 = new THREE.Mesh(new THREE.TorusGeometry(data.radius * 0.72, 0.045, 16, 96), innerMat);
    const g2 = new THREE.Mesh(new THREE.TorusGeometry(data.radius * 0.98, 0.055, 16, 110), gimbalMat);
    const g3 = new THREE.Mesh(new THREE.TorusGeometry(data.radius * 1.26, 0.065, 16, 128), gimbalMat);

    // Add cardinal precision ticks on outer gimbal
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2;
      const spire = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.36, 0.06), gimbalMat);
      spire.position.set(Math.cos(a) * data.radius * 1.26, Math.sin(a) * data.radius * 1.26, 0);
      spire.rotation.z = a + Math.PI / 2;
      g3.add(spire);
    }

    tiltGroup.add(g1, g2, g3);
    instance.gimbals = [g1, g2, g3];

    // Subtle pulsing optical beacon visible from across the system so eagle-eyed users can spot it
    const bGeo = new THREE.BufferGeometry();
    bGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0], 3));
    const bMat = new THREE.PointsMaterial({
      color: 0xf6d48f,
      size: 6.5,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const beacon = new THREE.Points(bGeo, bMat);
    rootGroup.add(beacon);
    instance.beaconSprite = beacon;
  }

  // 9. Generous Invisible Raycast Hit-Sphere for Effortless Click & Touch Selection
  const hitRadius = data.isHiddenEasterEgg
    ? 3.8
    : Math.max(data.radius * 1.38, 2.35);
  const pickGeo = new THREE.SphereGeometry(hitRadius, 20, 16);
  const pickMat = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0,
    depthWrite: false,
    colorWrite: false,
  });
  const pickMesh = new THREE.Mesh(pickGeo, pickMat);
  pickMesh.userData.bodyId = data.id;
  rootGroup.add(pickMesh);
  instance.pickMesh = pickMesh;

  // 10. Orbital Trail & Guide for Orbiting Bodies
  if (!data.isCentral && data.orbit.semiMajorAxis > 0) {
    instance.trail = new OrbitalTrail(
      data.orbit,
      data.accentColor,
      Boolean(data.isHiddenEasterEgg)
    );
  }

  return instance;
}
