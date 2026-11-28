/** Where the moon and the stars are, for Explore's sky. Pure numbers, no three.js, so it can be tested on its own.
 *  Like the sun in daylight.ts this reads no location: the moon's and the stars' positions among the stars come from
 *  the date (a shortened version of the standard lunar theory, good to a few tenths of a degree), and they are placed
 *  in the sky with the same clock-based hour angle and fixed latitude as the sun, so the moon's phase, the side it is
 *  lit from and where it stands relative to the sun all agree with the sun the city is lit by. */

const rad = Math.PI / 180;
const deg = (r: number) => r / rad;
const wrap = (d: number) => ((d % 360) + 360) % 360;
const SYNODIC_MONTH = 29.530588853;

/** Julian day of a moment (universal time) */
export const julianDay = (date: Date) => date.getTime() / 864e5 + 2440587.5;

function obliquity(t: number) { return (23.4392911 - .0130042 * t) * rad; }

/** ecliptic → equatorial, in degrees */
function equatorial(lambda: number, beta: number, t: number): { ra: number; dec: number } {
  const e = obliquity(t), l = lambda * rad, b = beta * rad;
  const ra = Math.atan2(Math.sin(l) * Math.cos(e) - Math.tan(b) * Math.sin(e), Math.cos(l));
  const dec = Math.asin(Math.max(-1, Math.min(1, Math.sin(b) * Math.cos(e) + Math.cos(b) * Math.sin(e) * Math.sin(l))));
  return { ra: wrap(deg(ra)), dec: deg(dec) };
}

/** the sun's apparent ecliptic longitude, degrees (low precision, about 0.01°) */
export function sunLongitude(jd: number): number {
  const t = (jd - 2451545) / 36525, m = (357.52911 + 35999.05029 * t) * rad;
  const c = (1.914602 - .004817 * t) * Math.sin(m) + .019993 * Math.sin(2 * m) + .000289 * Math.sin(3 * m);
  return wrap(280.46646 + 36000.76983 * t + c);
}

/** the moon's geocentric ecliptic longitude and latitude (degrees) and distance (km): the largest terms of the
 *  standard lunar theory (Meeus, Astronomical Algorithms, ch. 47), good to about 0.3° */
export function moonEcliptic(jd: number): { lambda: number; beta: number; distance: number } {
  const t = (jd - 2451545) / 36525;
  const L = 218.3164477 + 481267.88123421 * t;
  const D = (297.8501921 + 445267.1114034 * t) * rad, M = (357.5291092 + 35999.0502909 * t) * rad;
  const Mm = (134.9633964 + 477198.8675055 * t) * rad, F = (93.272095 + 483202.0175233 * t) * rad;
  const s = Math.sin, c = Math.cos;
  const lambda = L + 6.288774 * s(Mm) + 1.274027 * s(2 * D - Mm) + .658314 * s(2 * D) + .213618 * s(2 * Mm)
    - .185116 * s(M) - .114332 * s(2 * F) + .058793 * s(2 * D - 2 * Mm) + .057066 * s(2 * D - M - Mm)
    + .053322 * s(2 * D + Mm) + .045758 * s(2 * D - M) - .040923 * s(M - Mm) - .03472 * s(D) - .030383 * s(M + Mm)
    + .015327 * s(2 * D - 2 * F) - .012528 * s(Mm + 2 * F) + .01098 * s(Mm - 2 * F) + .010675 * s(4 * D - Mm)
    + .010034 * s(3 * Mm) + .008548 * s(4 * D - 2 * Mm);
  const beta = 5.128122 * s(F) + .280602 * s(Mm + F) + .277693 * s(Mm - F) + .173237 * s(2 * D - F)
    + .055413 * s(2 * D - Mm + F) + .046271 * s(2 * D - Mm - F) + .032573 * s(2 * D + F) + .017198 * s(2 * Mm + F);
  const distance = 385000.56 - 20905.355 * c(Mm) - 3699.111 * c(2 * D - Mm) - 2955.968 * c(2 * D) - 569.925 * c(2 * Mm);
  return { lambda: wrap(lambda), beta, distance };
}

/** height above the horizon and compass bearing (0 = north, clockwise), degrees, as daylight.ts computes the sun's */
export function horizontal(hourAngle: number, dec: number, lat: number): { elevation: number; azimuth: number } {
  const h = hourAngle * rad, d = dec * rad, phi = lat * rad;
  const sinEl = Math.sin(phi) * Math.sin(d) + Math.cos(phi) * Math.cos(d) * Math.cos(h);
  const elevation = Math.asin(Math.max(-1, Math.min(1, sinEl)));
  const azimuth = Math.atan2(Math.sin(h), Math.cos(h) * Math.sin(phi) - Math.tan(d) * Math.cos(phi)) + Math.PI;
  return { elevation: deg(elevation), azimuth: wrap(deg(azimuth)) };
}

/** unit vector towards a point in the sky, in Explore's world: +x east, +y up, −z north */
export function skyVector(elevation: number, azimuth: number): [number, number, number] {
  const el = elevation * rad, az = azimuth * rad;
  return [Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)];
}

export interface MoonSky {
  /** height above the horizon (seen from the ground, so a little lower than from the earth's centre) and bearing */
  elevation: number; azimuth: number;
  dir: [number, number, number];
  /** lit fraction of the disc, 0 (new) to 1 (full) */
  illumination: number;
  /** days since new moon, and whether it is growing */
  age: number; waxing: boolean;
}
export interface Sky {
  /** the local sidereal time, degrees: a star stands due south (north of the equator) when it equals its right ascension */
  sidereal: number;
  moon: MoonSky;
}

/** The moon and the turning of the stars at a moment. `sunHourAngle` is the hour angle daylight.ts gives the sun (from
 *  the phone's clock), and `lat` the same fixed latitude, so everything in the sky shares one clock. */
export function skyAt(date: Date, sunHourAngle: number, lat: number): Sky {
  const jd = julianDay(date), t = (jd - 2451545) / 36525;
  const sunLambda = sunLongitude(jd), sun = equatorial(sunLambda, 0, t);
  const sidereal = wrap(sun.ra + sunHourAngle);
  const { lambda, beta, distance } = moonEcliptic(jd), moon = equatorial(lambda, beta, t);
  const geocentric = horizontal(sidereal - moon.ra, moon.dec, lat);
  // seen from the ground the moon stands lower than from the earth's centre, by up to its parallax (about 1°)
  const parallax = deg(Math.asin(6378.14 / distance));
  const elevation = geocentric.elevation - parallax * Math.cos(geocentric.elevation * rad);
  // phase: the angle sun–moon–earth from the elongation (the sun is 390 times further away than the moon)
  const elongation = Math.acos(Math.max(-1, Math.min(1, Math.cos(beta * rad) * Math.cos((lambda - sunLambda) * rad))));
  const phaseAngle = Math.atan2(149597870 * Math.sin(elongation), distance - 149597870 * Math.cos(elongation));
  const ahead = wrap(lambda - sunLambda);
  return {
    sidereal,
    moon: {
      elevation, azimuth: geocentric.azimuth, dir: skyVector(elevation, geocentric.azimuth),
      illumination: (1 + Math.cos(phaseAngle)) / 2, age: ahead / 360 * SYNODIC_MONTH, waxing: ahead < 180,
    },
  };
}

/** a star's place in the sky at a sidereal time (degrees) and latitude */
export function starAt(ra: number, dec: number, sidereal: number, lat: number) {
  return horizontal(sidereal - ra, dec, lat);
}
