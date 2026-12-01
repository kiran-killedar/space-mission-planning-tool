/**
 * Core astronomical, orbital mechanics, rendering, and UI data types
 * for the AETHER Space Visualization Platform.
 */

export type BodyCategory =
  | 'star'
  | 'terrestrial'
  | 'gas_giant'
  | 'ice_giant'
  | 'dwarf_planet'
  | 'moon'
  | 'artificial_satellite'
  | 'spacecraft'
  | 'asteroid'
  | 'comet'
  | 'kuiper_belt_object'
  | 'trans_neptunian_object'
  | 'lagrange_observatory';

/** High-level scientific taxonomy classes required across the platform. */
export type ObjectClassification =
  | 'Star'
  | 'Planet'
  | 'Dwarf Planet'
  | 'Natural Satellite'
  | 'Artificial Satellite'
  | 'Spacecraft'
  | 'Earth Orbit Satellite'
  | 'Space Telescope'
  | 'Space Station'
  | 'Navigation Constellation'
  | 'Deep Space Probe'
  | 'Lander'
  | 'Rover'
  | 'Orbiter'
  | 'Main Belt Asteroid'
  | 'Near-Earth Object'
  | 'Potentially Hazardous Asteroid'
  | 'Trojan Asteroid'
  | 'Centaur'
  | 'Asteroid'
  | 'Comet'
  | 'Short-Period Comet'
  | 'Long-Period Comet'
  | 'Kuiper Belt Object'
  | 'Trans-Neptunian Object'
  | 'Lagrange Point Observatory';

export type SpacecraftCategoryType =
  | 'Earth Orbit Satellite'
  | 'Space Telescope'
  | 'Space Station'
  | 'Navigation Constellation'
  | 'Deep Space Probe'
  | 'Lander'
  | 'Rover'
  | 'Orbiter';

export type MissionEventKind =
  | 'launch'
  | 'maneuver'
  | 'flyby'
  | 'orbit_insertion'
  | 'landing'
  | 'science'
  | 'end_of_mission'
  | 'tcm'
  | 'deployment'
  | 'communication';

export interface MissionEvent {
  id: string;
  title: string;
  epochIso: string;
  epochMs: number;
  kind: MissionEventKind;
  description: string;
  targetBodyId?: string;
}

export interface TrajectoryWaypoint {
  epochMs: number;
  /** Heliocentric (or parent-relative) ECLIPJ2000 Y-up position in km. */
  positionKm: [number, number, number];
  label?: string;
}

export interface SurfaceAnchor {
  latDeg: number;
  lonDeg: number;
  siteName: string;
  elevationKm?: number;
}

/** Spacecraft subsystem definition for telemetry and attitude modeling. */
export interface SpacecraftSubsystem {
  id: string;
  name: string;
  kind: 'solar_array' | 'antenna' | 'thruster' | 'instrument' | 'thermal' | 'power' | 'structure';
  /** Operational status. */
  status: 'nominal' | 'degraded' | 'offline';
  /** Power draw or generation in watts (positive = generation, negative = draw). */
  powerWatts?: number;
  /** Mass in kg. */
  massKg?: number;
}

/** A propulsive maneuver burn record. */
export interface ManeuverBurn {
  id: string;
  label: string;
  epochMs: number;
  /** Delta-V magnitude in m/s. */
  deltaVMs: number;
  /** Burn duration in seconds. */
  durationSec: number;
  /** Propellant consumed in kg. */
  propellantKg?: number;
  /** Thrust vector direction (unit vector in ECLIPJ2000 Y-up). */
  thrustDirection?: [number, number, number];
}

/** Instantaneous spacecraft telemetry computation result. */
export interface SpacecraftTelemetryPacket {
  /** One-way signal light time from Earth in seconds. */
  earthLightTimeSec: number;
  /** Two-way (round-trip) DSN signal delay in seconds. */
  dsnRoundTripSec: number;
  /** Distance from Earth in km. */
  earthDistanceKm: number;
  /** Distance from Sun in km. */
  sunDistanceKm: number;
  /** Solar array power output in watts (inverse-square law). */
  solarPowerWatts: number;
  /** Solar irradiance at spacecraft position in W/m². */
  solarIrradianceWm2: number;
  /** Speed relative to parent body in km/s. */
  speedKmS: number;
  /** Speed relative to Sun in km/s. */
  helioSpeedKmS: number;
  /** Remaining propellant fraction [0..1], if tracked. */
  propellantFraction?: number;
  /** High-gain antenna pointing error from Earth in degrees. */
  antennaPointingErrorDeg?: number;
  /** Mission elapsed time in days since launch. */
  missionElapsedDays: number;
}

/** Visual marker for a mission event placed along the 3D trajectory. */
export interface TrajectoryEventMarker {
  eventId: string;
  kind: MissionEventKind;
  label: string;
  epochMs: number;
  /** Scene-space 3D position of the marker. */
  scenePosition: [number, number, number];
  /** Accent color for the marker glyph. */
  color: string;
  /** Target body id for context (flyby target, orbit insertion host, etc.). */
  targetBodyId?: string;
}

export interface MissionProfile {
  missionType: SpacecraftCategoryType;
  status: 'Active' | 'Completed' | 'Planned';
  agency: string;
  launchDateIso: string;
  launchEpochMs: number;
  endDateIso?: string;
  endEpochMs?: number;
  launchSite: string;
  launchVehicle: string;
  constellationPlane?: string;
  surfaceAnchor?: SurfaceAnchor;
  events: MissionEvent[];
  waypoints?: TrajectoryWaypoint[];
  /** Subsystem manifest for telemetry modeling. */
  subsystems?: SpacecraftSubsystem[];
  /** Propulsive maneuver burn records. */
  maneuvers?: ManeuverBurn[];
  /** Solar array rated power at 1 AU in watts (for inverse-square telemetry). */
  solarArrayPower1AU?: number;
  /** Initial propellant mass in kg (for propellant fraction tracking). */
  initialPropellantKg?: number;
}

export type SmallBodyOrbitClass =
  | 'MBA'
  | 'NEO'
  | 'PHA'
  | 'TRO'
  | 'CEN'
  | 'SPC'
  | 'LPC'
  | 'COM'
  | 'KBO'
  | 'TNO';

export interface SmallBodyMetadata {
  /** MPC/JPL small-body orbit classification code. */
  orbitClass: SmallBodyOrbitClass;
  /** Tholen / SMASS spectral taxonomic class (e.g. 'C', 'S', 'M', 'V', 'D', 'B'). */
  spectralType?: string;
  /** Absolute visual magnitude H. */
  absoluteMagnitudeH: number;
  /** Earth Minimum Orbit Intersection Distance (MOID) in AU. */
  earthMoidAu?: number;
  /** Flag indicating Potentially Hazardous Asteroid (MOID <= 0.05 AU and H <= 22.0). */
  isPotentiallyHazardous?: boolean;
  /** Official MPC provisional or permanent designation (e.g. '2004 MN4', 'C/1995 O1'). */
  mpcDesignation: string;
  /** Trojan Lagrange node if applicable. */
  lagrangeNode?: 'L4' | 'L5';
}

export interface DiscoveryMetadata {
  discoveredBy: string;
  discoveryYear: number | 'Prehistoric';
  discoverySite?: string;
  discoveryMethod?: string;
}

export interface ScientificReference {
  title: string;
  source: string;
  year: number;
  identifier?: string;
}

/** NAIF SPICE integer body identifier (e.g., 0=SSB, 10=Sun, 399=Earth, 301=Moon). */
export type NaifBodyId = number;

/** SPICE-compatible astronomical reference frame. */
export type ReferenceFrame = 'ECLIPJ2000' | 'J2000';

/** Coordinate origin for positions, velocities, and 3D scene centering. */
export type CoordinateOrigin = 'heliocentric' | 'barycentric';

/** 6-DOF SPICE-compatible Cartesian state vector (km and km/s). */
export interface StateVector {
  positionKm: [number, number, number];
  velocityKmS: [number, number, number];
  frame: ReferenceFrame;
}

/** Spherical / Equatorial or Ecliptic sky coordinates. */
export interface SphericalCoordinates {
  /** Longitude (ECLIPJ2000) or Right Ascension (J2000) in degrees [0..360). */
  longitudeDeg: number;
  /** Latitude (ECLIPJ2000) or Declination (J2000) in degrees [-90..+90]. */
  latitudeDeg: number;
  /** Radial distance in kilometers. */
  rangeKm: number;
}

/**
 * Extensible renderer archetype identifier.
 * Future planetary renderers can register custom kinds in BodyRendererRegistry.
 */
export type BodyRenderKind =
  | 'star'
  | 'rocky_planet'
  | 'earth_like'
  | 'gas_giant'
  | 'ice_giant'
  | 'lunar'
  | 'spacecraft'
  | (string & {});

export type CanonicalScaleMode = 'true_scale' | 'educational' | 'compressed';

export type ScaleMode = CanonicalScaleMode | 'schematic' | 'realistic';

export type CameraMode = 'orbit' | 'follow' | 'surface' | 'free';

export interface SurfaceObserverConfig {
  bodyId: string;
  siteName: string;
  latDeg: number;
  lonDeg: number;
  /** Compass azimuth in degrees (0=North, 90=East, 180=South, 270=West). */
  azimuthDeg: number;
  /** Horizon elevation look angle in degrees (-5..+88). */
  elevationDeg: number;
}

export interface CameraBookmark {
  id: string;
  label: string;
  createdAtIso: string;
  cameraMode: CameraMode;
  targetBodyId: string;
  offsetDirection: [number, number, number];
  distanceInRadii: number;
  scaleMode: ScaleMode;
  epochMs?: number;
  surfaceObserver?: SurfaceObserverConfig;
}

export interface SecularKeplerianRates {
  /** Semi-major axis drift in km per Julian century. */
  semiMajorAxisKmPerCy?: number;
  /** Eccentricity drift per Julian century. */
  eccentricityPerCy?: number;
  /** Inclination drift in degrees per Julian century. */
  inclinationDegPerCy?: number;
  /** Longitude of ascending node rate in degrees per Julian century. */
  ascendingNodeDegPerCy?: number;
  /** Argument of periapsis rate in degrees per Julian century. */
  argPeriapsisDegPerCy?: number;
  /** Mean longitude / anomaly rate correction in degrees per Julian century. */
  meanLongitudeDegPerCy?: number;
}

/**
 * Standish / JPL outer-planet trigonometric perturbation coefficients (b, c, s, f)
 * for computing mean anomaly M = L - omega_bar + b*T^2 + c*cos(f*T) + s*sin(f*T).
 */
export interface OuterPlanetPerturbationTerms {
  b: number;
  c: number;
  s: number;
  f: number;
}

export interface KeplerianElements {
  /** Semi-major axis in kilometers. */
  semiMajorAxisKm: number;
  /** Orbital eccentricity (0 = circular, <1 = elliptical). */
  eccentricity: number;
  /** Inclination relative to reference plane in degrees. */
  inclinationDeg: number;
  /** Longitude of ascending node (Omega) in degrees. */
  ascendingNodeDeg: number;
  /** Argument of periapsis (omega) in degrees. */
  argPeriapsisDeg: number;
  /** Mean anomaly at J2000 epoch in degrees. */
  meanAnomalyJ2000Deg: number;
  /** Orbital sidereal period in Earth days. */
  orbitalPeriodDays: number;
  /** Optional J2000 secular orbital element rates per Julian century (36,525 days). */
  ratesPerCentury?: SecularKeplerianRates;
  /** Reference plane of elements: 'ecliptic' (ECLIPJ2000, default) or 'parent_equator' (IAU planet equator). */
  referencePlane?: 'ecliptic' | 'parent_equator';
}

export interface AtmosphereConfig {
  /** Primary Rayleigh scatter tint (hex color). */
  color: string;
  /** Sunset / Mie forward-scattering tint (hex color). */
  rimColor: string;
  /** Normalized optical density [0..1.5]. */
  density: number;
  /** Relative scale height thickness factor over body radius (e.g. 0.045). */
  scaleHeightRatio: number;
}

export interface RingSystemConfig {
  /** Inner radius as multiple of body radius. */
  innerRadiusRatio: number;
  /** Outer radius as multiple of body radius. */
  outerRadiusRatio: number;
  /** Base tint color (hex). */
  primaryColor: string;
  /** Secondary band tint color (hex). */
  secondaryColor: string;
  /** Ring plane axial tilt offset if any, in degrees. */
  tiltDeg?: number;
  /** Overall opacity [0..1]. */
  opacity: number;
}

export interface SurfaceShaderConfig {
  /** Primary terrain/cloud base color. */
  primaryColor: string;
  /** Secondary highland/band/continent color. */
  secondaryColor: string;
  /** Accent color (polar caps, craters, storms, or city lights). */
  accentColor: string;
  /** Deep ocean or dark basaltic mare color. */
  deepColor: string;
  /** Procedural noise frequency scale. */
  noiseScale: number;
  /** Banding strength [0..1] for gas giants vs terrestrial noise. */
  banding: number;
  /** Crater density [0..1] for airless/lunar bodies. */
  craterDensity: number;
  /** Specular ocean reflectivity [0..1]. */
  oceanSpecular: number;
  /** Cloud cover density [0..1]. */
  cloudCover: number;
  /** Emissive intensity (stars, lava worlds, night-side lights). */
  emissiveStrength: number;
}

export interface MissionSite {
  id: string;
  name: string;
  latDeg: number;
  lonDeg: number;
  description: string;
  year: number;
  agency: string;
}

export interface CelestialBodyPhysical {
  /** Volumetric mean radius in km. */
  radiusKm: number;
  /** Mass in kilograms. */
  massKg: number;
  /** Surface gravity in m/s^2. */
  gravityMs2: number;
  /** Mean surface/effective temperature in Kelvin. */
  meanTempK: number;
  /** Sidereal rotation period in hours (negative = retrograde). */
  rotationPeriodHours: number;
  /** Axial tilt (obliquity) in degrees. */
  axialTiltDeg: number;
  /** Geometric albedo. */
  albedo: number;
}

/** Supported scientific dataset authorities & ingestion pipelines. */
export type DatasetProviderType =
  | 'NASA'
  | 'JPL'
  | 'SPICE'
  | 'MPC'
  | 'IAU'
  | 'PUBLIC_MISSION';

export interface DatasetProvenance {
  provider: DatasetProviderType;
  datasetId: string;
  datasetName: string;
  version: string;
  revisionNumber: number;
  ingestedAtIso: string;
  checksum: string;
  citation: string;
  updatedFields: string[];
}

export interface CelestialBodyDescriptor {
  id: string;
  /** NAIF SPICE integer ID for Horizons/SPICE compatibility. */
  naifId?: NaifBodyId;
  name: string;
  designation: string;
  category: BodyCategory;
  /** Canonical scientific object classification. */
  classification?: ObjectClassification;
  /** Declared primary ephemeris data source identifier. */
  ephemerisSource?: string;
  /** Discovery provenance metadata. */
  discovery?: DiscoveryMetadata;
  /** Dynamic dataset ingestion provenance & version lineage. */
  provenance?: DatasetProvenance;
  /** Published scientific citations and catalog references. */
  references?: ScientificReference[];
  /** Specialized scientific metadata for asteroids, comets, NEOs, PHAs, Trojans, and Centaurs. */
  smallBody?: SmallBodyMetadata;
  /** Structured mission profile, timeline events, launch info, waypoints, and surface anchors. */
  mission?: MissionProfile;
  /** Rendering tier: 'hero' gets full shader mesh; 'instanced' uses GPU batching for 10k+ objects. */
  renderTier?: 'hero' | 'instanced';
  renderKind: BodyRenderKind;
  /** Parent body ID (null for the central Sun). */
  parentId: string | null;
  tagline: string;
  description: string;
  accentHex: string;
  physical: CelestialBodyPhysical;
  orbit: KeplerianElements | null;
  surface: SurfaceShaderConfig;
  atmosphere?: AtmosphereConfig;
  rings?: RingSystemConfig;
  missionSites?: MissionSite[];
  /** Schematic visual multiplier overrides for readable overview mode. */
  schematicRadiusScale?: number;
}

export type CameraPresetId =
  | 'solar-overview'
  | 'inner-system'
  | 'earth-moon'
  | 'lunar-south-pole'
  | 'saturn-rings'
  | 'ecliptic-top';

export interface CameraPreset {
  id: CameraPresetId;
  label: string;
  shortLabel: string;
  description: string;
  targetBodyId: string;
  /** Offset direction vector (normalized or scaled relative to target visual radius). */
  offsetDirection: [number, number, number];
  /** Distance multiplier in target visual radii (or scene units if absolute). */
  distanceInRadii: number;
  /** Minimum distance in scene units to avoid clipping inside small bodies. */
  minDistanceUnits: number;
  /** Optional scale mode recommendation. */
  recommendedScaleMode?: ScaleMode;
}

export interface ProjectedLabel {
  id: string;
  name: string;
  designation: string;
  category: BodyCategory;
  accentHex: string;
  screenX: number;
  screenY: number;
  visible: boolean;
  opacity: number;
  distanceKm: number;
  isSelected: boolean;
  isHovered: boolean;
  parentId: string | null;
}

export interface BodyEphemerisState {
  id: string;
  naifId?: NaifBodyId;
  /** Ephemeris provider source identifier (e.g. 'JPL-HORIZONS-TABLE', 'JPL-STANDISH-250', 'ELP2000-TRUNC'). */
  ephemerisSource: string;
  /** Position relative to parent body in km (Three.js Y-up ecliptic frame). */
  localPositionKm: [number, number, number];
  /** Velocity relative to parent body in km/s (Three.js Y-up ecliptic frame). */
  localVelocityKmS: [number, number, number];
  /** Heliocentric position in km (Three.js Y-up ecliptic frame). */
  heliocentricPositionKm: [number, number, number];
  /** Heliocentric velocity in km/s (Three.js Y-up ecliptic frame). */
  heliocentricVelocityKmS: [number, number, number];
  /** Solar System Barycentric (SSB) position in km (Three.js Y-up ecliptic frame). */
  barycentricPositionKm: [number, number, number];
  /** Solar System Barycentric (SSB) velocity in km/s (Three.js Y-up ecliptic frame). */
  barycentricVelocityKmS: [number, number, number];
  /** State vector in standard right-handed ECLIPJ2000 (Z-north) or J2000 (ICRF) for active origin. */
  stateVector: StateVector;
  /** Ecliptic longitude/latitude & Equatorial RA/Dec relative to active origin (or Earth for sky coords). */
  eclipticCoords: SphericalCoordinates;
  equatorialCoords: SphericalCoordinates;
  /** Instantaneous orbital speed in km/s relative to parent. */
  orbitalSpeedKmS: number;
  /** Distance from parent in km. */
  parentDistanceKm: number;
  /** Distance from Sun in km. */
  heliocentricDistanceKm: number;
  /** Distance from Solar System Barycenter in km. */
  barycentricDistanceKm: number;
  /** One-way light time from Sun (or SSB) in seconds. */
  lightTimeSeconds: number;
  /** True anomaly in degrees. */
  trueAnomalyDeg: number;
}

export interface TelemetrySnapshot {
  cameraDistanceKm: number;
  cameraTargetId: string;
  fps: number;
  visibleBodyCount: number;
}
