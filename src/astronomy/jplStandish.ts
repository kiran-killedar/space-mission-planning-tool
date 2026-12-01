import { AU_IN_KM, DEG_TO_RAD, RAD_TO_DEG } from './constants';
import { eclipJ2000ToThreeYUp } from './frames';
import { DAYS_PER_JULIAN_CENTURY } from './timeEngine';

export interface StandishPlanetRecord {
  id: string;
  naifId: number;
  /** Mass in kg (IAU / DE440 consistent). */
  massKg: number;
  a0: number;
  aDot: number;
  e0: number;
  eDot: number;
  i0: number;
  iDot: number;
  l0: number;
  lDot: number;
  wBar0: number;
  wBarDot: number;
  omega0: number;
  omegaDot: number;
  b: number;
  c: number;
  s: number;
  f: number;
}

/**
 * NASA JPL Solar System Dynamics (E.M. Standish) Table 2a Keplerian elements
 * and perturbation parameters valid across 3000 BC – 3000 AD in ECLIPJ2000.
 */
export const JPL_STANDISH_PLANETS: Readonly<Record<string, StandishPlanetRecord>> = {
  mercury: {
    id: 'mercury',
    naifId: 199,
    massKg: 3.3011e23,
    a0: 0.38709843,
    aDot: 0.0,
    e0: 0.20563661,
    eDot: 0.00002123,
    i0: 7.00559432,
    iDot: -0.00590158,
    l0: 252.25166724,
    lDot: 149472.67486623,
    wBar0: 77.45771895,
    wBarDot: 0.15940013,
    omega0: 48.33961819,
    omegaDot: -0.12214182,
    b: 0,
    c: 0,
    s: 0,
    f: 0,
  },
  venus: {
    id: 'venus',
    naifId: 299,
    massKg: 4.8675e24,
    a0: 0.72332102,
    aDot: -0.00000026,
    e0: 0.00676399,
    eDot: -0.00005107,
    i0: 3.39777545,
    iDot: 0.00043494,
    l0: 181.9797085,
    lDot: 58517.8156026,
    wBar0: 131.76755713,
    wBarDot: 0.05679648,
    omega0: 76.67261496,
    omegaDot: -0.27274174,
    b: 0,
    c: 0,
    s: 0,
    f: 0,
  },
  earth: {
    // Represents Earth-Moon Barycenter in Standish; refined by ELP Moon reflex offset
    id: 'earth',
    naifId: 399,
    massKg: 5.97237e24,
    a0: 1.0000018,
    aDot: -0.00000003,
    e0: 0.01673163,
    eDot: -0.00003661,
    i0: -0.00054346,
    iDot: -0.01337178,
    l0: 100.46691572,
    lDot: 35999.37306329,
    wBar0: 102.93005885,
    wBarDot: 0.3179526,
    omega0: -5.11260389,
    omegaDot: -0.24123856,
    b: 0,
    c: 0,
    s: 0,
    f: 0,
  },
  mars: {
    id: 'mars',
    naifId: 499,
    massKg: 6.4171e23,
    a0: 1.52371243,
    aDot: 0.00000097,
    e0: 0.09336511,
    eDot: 0.00009149,
    i0: 1.85181869,
    iDot: -0.00724757,
    l0: -4.56813164,
    lDot: 19140.29934243,
    wBar0: -23.91744784,
    wBarDot: 0.45223625,
    omega0: 49.71320984,
    omegaDot: -0.26852431,
    b: 0,
    c: 0,
    s: 0,
    f: 0,
  },
  jupiter: {
    id: 'jupiter',
    naifId: 599,
    massKg: 1.8982e27,
    a0: 5.20248019,
    aDot: -0.00002864,
    e0: 0.0485359,
    eDot: 0.00018026,
    i0: 1.29861416,
    iDot: -0.00322699,
    l0: 34.33479152,
    lDot: 3034.90371757,
    wBar0: 14.27495244,
    wBarDot: 0.18199196,
    omega0: 100.29282654,
    omegaDot: 0.13024619,
    b: -0.00012452,
    c: 0.0606406,
    s: -0.35635438,
    f: 38.35125,
  },
  saturn: {
    id: 'saturn',
    naifId: 699,
    massKg: 5.6834e26,
    a0: 9.54149883,
    aDot: -0.00003065,
    e0: 0.05550825,
    eDot: -0.00032044,
    i0: 2.49424102,
    iDot: 0.00451969,
    l0: 50.07571329,
    lDot: 1222.11494724,
    wBar0: 92.86136063,
    wBarDot: 0.54179478,
    omega0: 113.63998702,
    omegaDot: -0.25015002,
    b: 0.00025899,
    c: -0.13434469,
    s: 0.87320147,
    f: 38.35125,
  },
  uranus: {
    id: 'uranus',
    naifId: 799,
    massKg: 8.681e25,
    a0: 19.18797948,
    aDot: -0.00020455,
    e0: 0.0468574,
    eDot: -0.0000155,
    i0: 0.77298127,
    iDot: -0.00180155,
    l0: 314.20276625,
    lDot: 428.49512595,
    wBar0: 172.43404441,
    wBarDot: 0.09266985,
    omega0: 73.96250215,
    omegaDot: 0.05739699,
    b: 0.00058331,
    c: -0.97731848,
    s: 0.17689245,
    f: 7.67025,
  },
  neptune: {
    id: 'neptune',
    naifId: 899,
    massKg: 1.02413e26,
    a0: 30.06952752,
    aDot: 0.00006447,
    e0: 0.00895439,
    eDot: 0.00000818,
    i0: 1.7700552,
    iDot: 0.000224,
    l0: 304.22289287,
    lDot: 218.46515314,
    wBar0: 46.68158724,
    wBarDot: 0.01009938,
    omega0: 131.78635853,
    omegaDot: -0.00606302,
    b: -0.00041348,
    c: 0.68346318,
    s: -0.10162547,
    f: 7.67025,
  },
  pluto: {
    id: 'pluto',
    naifId: 999,
    massKg: 1.303e22,
    a0: 39.48686035,
    aDot: 0.00449751,
    e0: 0.24885238,
    eDot: 0.00006016,
    i0: 17.1410426,
    iDot: 0.00000501,
    l0: 238.96535011,
    lDot: 145.18042903,
    wBar0: 224.09702598,
    wBarDot: -0.00968827,
    omega0: 110.30167986,
    omegaDot: -0.00809981,
    b: -0.01262724,
    c: 0,
    s: 0,
    f: 0,
  },
};

export interface AnalyticalStateSample {
  positionKm: [number, number, number];
  velocityKmS: [number, number, number];
  distanceKm: number;
  speedKmS: number;
  trueAnomalyDeg: number;
}

/**
 * Evaluates a JPL Standish planetary record at daysSinceJ2000Tdb in Three.js Y-up
 * ECLIPJ2000 coordinates (km and km/s).
 */
export function evaluateStandishPlanet(
  record: StandishPlanetRecord,
  daysSinceJ2000Tdb: number,
): AnalyticalStateSample {
  const T = Math.max(-30, Math.min(30, daysSinceJ2000Tdb / DAYS_PER_JULIAN_CENTURY));

  const aKm = Math.max(0.05, record.a0 + record.aDot * T) * AU_IN_KM;
  const e = Math.min(Math.max(record.e0 + record.eDot * T, 0), 0.999);
  const inc = (record.i0 + record.iDot * T) * DEG_TO_RAD;
  const L = record.l0 + record.lDot * T;
  const wBar = record.wBar0 + record.wBarDot * T;
  const bigOmega = (record.omega0 + record.omegaDot * T) * DEG_TO_RAD;
  const omega = wBar * DEG_TO_RAD - bigOmega;

  const MdegRaw =
    L -
    wBar +
    record.b * T * T +
    record.c * Math.cos(record.f * T * DEG_TO_RAD) +
    record.s * Math.sin(record.f * T * DEG_TO_RAD);

  let M = (((MdegRaw % 360) + 360) % 360);
  if (M > 180) M -= 360;
  const Mrad = M * DEG_TO_RAD;

  // Solve M = E - e * sin(E)
  let E = Mrad + e * Math.sin(Mrad);
  for (let k = 0; k < 12; k++) {
    const dE = (Mrad - (E - e * Math.sin(E))) / (1 - e * Math.cos(E));
    E += dE;
    if (Math.abs(dE) < 1e-12) break;
  }

  const cosE = Math.cos(E);
  const sinE = Math.sin(E);
  const sqrtOneMinusESq = Math.sqrt(1 - e * e);

  // Perifocal position in km
  const xOrb = aKm * (cosE - e);
  const yOrb = aKm * sqrtOneMinusESq * sinE;
  const r = Math.hypot(xOrb, yOrb);

  // True anomaly in degrees [0, 360)
  let nuDeg = Math.atan2(yOrb, xOrb) * RAD_TO_DEG;
  if (nuDeg < 0) nuDeg += 360;

  // Analytic perifocal velocity in km/s: n = lDot (deg/cy) -> rad/s
  const lDotRadPerSec = (record.lDot * DEG_TO_RAD) / (DAYS_PER_JULIAN_CENTURY * 86_400);
  const vxOrb = -((lDotRadPerSec * aKm * aKm) / Math.max(r, 1)) * sinE;
  const vyOrb = ((lDotRadPerSec * aKm * aKm * sqrtOneMinusESq) / Math.max(r, 1)) * cosE;

  // Rotate perifocal -> ECLIPJ2000 (Z-north)
  const cosO = Math.cos(bigOmega);
  const sinO = Math.sin(bigOmega);
  const cosW = Math.cos(omega);
  const sinW = Math.sin(omega);
  const cosI = Math.cos(inc);
  const sinI = Math.sin(inc);

  const px = cosO * cosW - sinO * sinW * cosI;
  const py = sinO * cosW + cosO * sinW * cosI;
  const pz = sinW * sinI;

  const qx = -cosO * sinW - sinO * cosW * cosI;
  const qy = -sinO * sinW + cosO * cosW * cosI;
  const qz = cosW * sinI;

  const posEcl: [number, number, number] = [
    px * xOrb + qx * yOrb,
    py * xOrb + qy * yOrb,
    pz * xOrb + qz * yOrb,
  ];
  const velEcl: [number, number, number] = [
    px * vxOrb + qx * vyOrb,
    py * vxOrb + qy * vyOrb,
    pz * vxOrb + qz * vyOrb,
  ];

  const speedKmS = Math.hypot(velEcl[0], velEcl[1], velEcl[2]);
  return {
    positionKm: eclipJ2000ToThreeYUp(posEcl),
    velocityKmS: eclipJ2000ToThreeYUp(velEcl),
    distanceKm: r,
    speedKmS,
    trueAnomalyDeg: nuDeg,
  };
}

/**
 * Evaluates Moon's geocentric state vector in ECLIPJ2000 (Three.js Y-up)
 * using the ELP-2000 / Meeus Chapter 47 periodic lunar perturbation series.
 */
function evaluateElpMoonPositionEclKm(daysSinceJ2000Tdb: number): {
  posEclKm: [number, number, number];
  lonDeg: number;
  rangeKm: number;
} {
  const T = daysSinceJ2000Tdb / DAYS_PER_JULIAN_CENTURY;
  const T2 = T * T;
  const T3 = T2 * T;
  const T4 = T3 * T;

  // Mean longitude L', mean elongation D, Sun mean anomaly M, Moon mean anomaly M', arg of latitude F
  const Lp = 218.3164477 + 481267.88123421 * T - 0.0015786 * T2 + T3 / 538841 - T4 / 65194000;
  const D = 297.8501921 + 445267.1114034 * T - 0.0018819 * T2 + T3 / 545868 - T4 / 113065000;
  const M = 357.5291092 + 35999.0502909 * T - 0.0001536 * T2 + T3 / 24490000;
  const Mp = 134.9633964 + 477198.8675055 * T + 0.0087414 * T2 + T3 / 69699 - T4 / 14712000;
  const F = 93.272095 + 483202.0175233 * T - 0.0036539 * T2 - T3 / 3526000 + T4 / 863310000;

  const A1 = 119.75 + 131.849 * T;
  const A2 = 53.09 + 479264.29 * T;
  const A3 = 313.45 + 481266.484 * T;

  const E = 1 - 0.002516 * T - 0.0000074 * T2;
  const E2 = E * E;

  const dr = DEG_TO_RAD;

  // Principal longitude & distance terms [D, M, M', F, SigmaL (1e-6 deg), SigmaR (m)]
  const LR_TERMS: ReadonlyArray<readonly [number, number, number, number, number, number]> = [
    [0, 0, 1, 0, 6288774, -20905355],
    [2, 0, -1, 0, 1274027, -3699111],
    [2, 0, 0, 0, 658314, -2955968],
    [0, 0, 2, 0, 213618, -569925],
    [0, 1, 0, 0, -185116, 48888],
    [0, 0, 0, 2, -114332, -3149],
    [2, 0, -2, 0, 58793, 246158],
    [2, -1, -1, 0, 57066, -152138],
    [2, 0, 1, 0, 53322, -170733],
    [2, -1, 0, 0, 45758, -204586],
    [0, 1, -1, 0, -40923, -129620],
    [1, 0, 0, 0, -34720, 108743],
    [0, 1, 1, 0, -30383, 104755],
    [2, 0, 0, -2, 15327, 10321],
    [0, 0, 1, 2, -12528, 0],
    [0, 0, 1, -2, 10980, 79661],
    [4, 0, -1, 0, 10675, -34782],
    [0, 0, 3, 0, 10034, -23210],
    [4, 0, -2, 0, 8548, -21636],
    [2, 1, -1, 0, -7888, 24208],
    [2, 1, 0, 0, -6766, 30824],
    [1, 0, -1, 0, -5163, -8379],
    [1, 1, 0, 0, 4987, -16675],
    [2, -1, 1, 0, 4036, -12831],
    [2, 0, 2, 0, 3994, -10445],
    [4, 0, 0, 0, 3861, -11650],
    [2, 0, -3, 0, 3665, 14403],
    [0, 1, -2, 0, -2689, -7003],
    [2, 0, -1, 2, -2602, 0],
    [2, -1, -2, 0, 2390, 10056],
    [1, 0, 1, 0, -2348, 6322],
    [2, -2, 0, 0, 2236, -9884],
  ];

  // Principal latitude terms [D, M, M', F, SigmaB (1e-6 deg)]
  const B_TERMS: ReadonlyArray<readonly [number, number, number, number, number]> = [
    [0, 0, 0, 1, 5128122],
    [0, 0, 1, 1, 280602],
    [0, 0, 1, -1, 277693],
    [2, 0, 0, -1, 173237],
    [2, 0, -1, 1, 55413],
    [2, 0, -1, -1, 46271],
    [2, 0, 0, 1, 32573],
    [0, 0, 2, 1, 17198],
    [2, 0, 1, -1, 9266],
    [0, 0, 2, -1, 8822],
    [2, -1, 0, -1, 8216],
    [2, 0, -2, -1, 4324],
    [2, 0, 1, 1, 4200],
    [2, 1, 0, -1, -3359],
  ];

  let sumL = 0;
  let sumR = 0;
  for (const [kD, kM, kMp, kF, cL, cR] of LR_TERMS) {
    const arg = (kD * D + kM * M + kMp * Mp + kF * F) * dr;
    const eFactor = Math.abs(kM) === 1 ? E : Math.abs(kM) === 2 ? E2 : 1;
    sumL += cL * eFactor * Math.sin(arg);
    sumR += cR * eFactor * Math.cos(arg);
  }
  sumL +=
    3958 * Math.sin(A1 * dr) +
    1962 * Math.sin((Lp - F) * dr) +
    318 * Math.sin(A2 * dr);

  let sumB = 0;
  for (const [kD, kM, kMp, kF, cB] of B_TERMS) {
    const arg = (kD * D + kM * M + kMp * Mp + kF * F) * dr;
    const eFactor = Math.abs(kM) === 1 ? E : 1;
    sumB += cB * eFactor * Math.sin(arg);
  }
  sumB +=
    -2235 * Math.sin(Lp * dr) +
    382 * Math.sin(A3 * dr) +
    175 * Math.sin((A1 - F) * dr) +
    175 * Math.sin((A1 + F) * dr);

  const lonDeg = (((Lp + sumL / 1_000_000) % 360) + 360) % 360;
  const latDeg = sumB / 1_000_000;
  const rangeKm = 385_000.56 + sumR / 1_000;

  const lonRad = lonDeg * dr;
  const latRad = latDeg * dr;

  const x = rangeKm * Math.cos(latRad) * Math.cos(lonRad);
  const y = rangeKm * Math.cos(latRad) * Math.sin(lonRad);
  const z = rangeKm * Math.sin(latRad);

  return {
    posEclKm: [x, y, z],
    lonDeg,
    rangeKm,
  };
}

/**
 * Evaluates high-precision ELP-2000/Meeus geocentric lunar state vector
 * in Three.js Y-up ECLIPJ2000 coordinates (km and km/s).
 */
export function evaluateElpMoon(daysSinceJ2000Tdb: number): AnalyticalStateSample {
  const dtDays = 1 / 1440; // 1 minute central difference for exact smooth velocity
  const dtSec = dtDays * 86_400;

  const cur = evaluateElpMoonPositionEclKm(daysSinceJ2000Tdb);
  const prev = evaluateElpMoonPositionEclKm(daysSinceJ2000Tdb - dtDays);
  const next = evaluateElpMoonPositionEclKm(daysSinceJ2000Tdb + dtDays);

  const velEcl: [number, number, number] = [
    (next.posEclKm[0] - prev.posEclKm[0]) / (2 * dtSec),
    (next.posEclKm[1] - prev.posEclKm[1]) / (2 * dtSec),
    (next.posEclKm[2] - prev.posEclKm[2]) / (2 * dtSec),
  ];

  const speedKmS = Math.hypot(velEcl[0], velEcl[1], velEcl[2]);
  return {
    positionKm: eclipJ2000ToThreeYUp(cur.posEclKm),
    velocityKmS: eclipJ2000ToThreeYUp(velEcl),
    distanceKm: cur.rangeKm,
    speedKmS,
    trueAnomalyDeg: cur.lonDeg,
  };
}
