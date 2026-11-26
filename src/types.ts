export type ShaderArchetype =
  | 'terrestrial-carbon'
  | 'volcanic-magma'
  | 'cryo-ocean'
  | 'arid-canyon'
  | 'gas-giant'
  | 'crystalline-core'
  | 'precursor-relic';

export interface AtmosphericGas {
  formula: string;
  name: string;
  percentage: number;
  color: string;
}

export interface OrbitalParameters {
  /** Semi-major axis in scene units (0 for central body) */
  semiMajorAxis: number;
  /** Orbital eccentricity (0 = circle, < 0.2 = near-elliptical) */
  eccentricity: number;
  /** Orbital inclination in degrees */
  inclinationDeg: number;
  /** Longitude of ascending node in degrees */
  ascendingNodeDeg: number;
  /** Initial mean anomaly angle in radians */
  initialPhase: number;
  /** Angular orbital velocity in radians per simulation second at 1x speed */
  angularSpeed: number;
  /** Axial obliquity in degrees */
  axialTiltDeg: number;
  /** Sidereal self-rotation speed in radians per real second */
  rotationSpeed: number;
}

export interface RingConfiguration {
  innerRadius: number;
  outerRadius: number;
  tiltAdjustDeg?: number;
  colorInner: string;
  colorOuter: string;
  opacity: number;
}

export interface SubMoonConfig {
  name: string;
  radius: number;
  orbitRadius: number;
  orbitSpeed: number;
  inclinationDeg: number;
  color: string;
}

export interface ScientificProfile {
  designation: string;
  classification: string;
  mass: string;
  radiusKm: string;
  orbitalPeriod: string;
  semiMajorAxisAu: string;
  surfaceGravity: string;
  equilibriumTemp: string;
  surfacePressure: string;
  atmosphereSummary: string;
  atmosphericGases: AtmosphericGas[];
}

export interface CelestialBodyData {
  id: string;
  name: string;
  subtitle: string;
  archetype: ShaderArchetype;
  radius: number;
  accentColor: string;
  atmosphereColor: string;
  atmosphereTwilightColor: string;
  atmosphereIntensity: number;
  hasClouds?: boolean;
  hasCryoPlumes?: boolean;
  hasDebrisBelt?: boolean;
  isCentral?: boolean;
  isHiddenEasterEgg?: boolean;
  rings?: RingConfiguration;
  subMoon?: SubMoonConfig;
  orbit: OrbitalParameters;
  science: ScientificProfile;
  description: string;
  surfaceNote: string;
  cameraDistanceMultiplier: number;
}

export interface ConstellationStar {
  id: string;
  name: string;
  raDeg: number;
  decDeg: number;
  magnitude: number;
  color: string;
}

export interface ConstellationFigure {
  id: string;
  name: string;
  latinMeaning: string;
  stars: ConstellationStar[];
  segments: [number, number][];
}

export interface ProjectedBodyLabel {
  id: string;
  name: string;
  designation: string;
  x: number;
  y: number;
  visible: boolean;
  distance: number;
  isSelected: boolean;
  isHovered: boolean;
  isDiscovered: boolean;
  isHiddenEasterEgg: boolean;
  accentColor: string;
}

export interface SimulationStateSnapshot {
  selectedBodyId: string | null;
  hoveredBodyId: string | null;
  isPaused: boolean;
  timeScale: number;
  isCinematic: boolean;
  showOrbits: boolean;
  isEclipseActive: boolean;
  eclipseFactor: number;
  simulationDays: number;
  discoveredIds: string[];
  totalDiscoverable: number;
  easterEggUnlocked: boolean;
  cameraDistance: number;
  cinematicTargetName: string | null;
}
