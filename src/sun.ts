// Copyright (c) 2026 Michael Gevlich
// SPDX-License-Identifier: AGPL-3.0-only

import type { LonLat } from "@openglobus/og";

const RAD = Math.PI / 180;

/**
 * Where the real Sun is now: the azimuth from the north and the height over the horizon, degrees.
 */
export function getSunDirection(lonLat: LonLat): { azimuth: number; height: number } {
    // Low precision formulas of the Astronomical Almanac, good to 0.01 degree
    const days = Date.now() / 86400000 - 10957.5;
    const anomaly = (357.529 + 0.98560028 * days) * RAD;
    const sunLon = (280.459 + 0.98564736 * days + 1.915 * Math.sin(anomaly) + 0.02 * Math.sin(2 * anomaly)) * RAD;
    const tilt = 23.436 * RAD;

    const ascension = Math.atan2(Math.cos(tilt) * Math.sin(sunLon), Math.cos(sunLon));
    const decl = Math.asin(Math.sin(tilt) * Math.sin(sunLon));

    // How far the Sun is to the east of the place
    const angle = ascension - (280.46062 + 360.98564737 * days + lonLat.lon) * RAD;
    const lat = lonLat.lat * RAD;

    const east = Math.cos(decl) * Math.sin(angle);
    const north = Math.sin(decl) * Math.cos(lat) - Math.cos(decl) * Math.sin(lat) * Math.cos(angle);
    const up = Math.sin(decl) * Math.sin(lat) + Math.cos(decl) * Math.cos(lat) * Math.cos(angle);

    return { azimuth: Math.atan2(east, north) / RAD, height: Math.asin(up) / RAD };
}
