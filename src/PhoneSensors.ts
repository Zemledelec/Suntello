// Copyright (c) 2026 Michael Gevlich
// SPDX-License-Identifier: AGPL-3.0-only

import { LonLat, Vec3 } from "@openglobus/og";
import type { Planet, PlanetCamera } from "@openglobus/og";
import geomagnetism from "geomagnetism";
import { getSunDirection } from "./sun";

// The lowest height of the eyes over the ground, meters
const EYE_HEIGHT = 1.7;

export const RAD = Math.PI / 180;

// Android has a separate event with the angles from the north
const ORIENTATION_EVENT = "ondeviceorientationabsolute" in window ? "deviceorientationabsolute" : "deviceorientation";

// Fields that only iPhone has
type IOSOrientationEvent = DeviceOrientationEvent & { webkitCompassHeading?: number; webkitCompassAccuracy?: number };
type IOSOrientationEventType = { requestPermission?: () => Promise<PermissionState> };

/**
 * Where the phone is and where it looks.
 */
export class PhoneSensors {
    public isCalibrated = false;

    protected _onChange: () => void;

    protected _lonLat: LonLat | null = null;
    protected _declination = 0;
    protected _compassOffset: number | null = null;
    protected _sunCorrection = 0;
    protected _useCompass = true;

    // Where the phone looks and where the top of its screen points: east, north, up
    protected _forward: number[] | null = null;
    protected _up: number[] = [];

    constructor(onChange: () => void) {
        this._onChange = onChange;
    }

    /**
     * Asks the user for the sensors and the position. Call it from a click, iPhone needs that.
     */
    public async start(planet: Planet) {
        // Without https browsers hide the sensors and the position
        if (!window.isSecureContext) {
            throw new Error("the site must be opened over https");
        }

        // iPhone gives the sensors only after a question to the user
        const permission = await (DeviceOrientationEvent as IOSOrientationEventType).requestPermission?.();

        if (permission === "denied") {
            throw new Error("Motion access is denied");
        }

        const position = await new Promise<GeolocationPosition>((resolve, reject) =>
            navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 10000 })
        );

        const lonLat = new LonLat(position.coords.longitude, position.coords.latitude);
        lonLat.height = (await planet.getHeightAboveELL(lonLat)) + EYE_HEIGHT;

        let altitude = position.coords.altitude;

        if (altitude !== null) {
            // iPhone gives the height over the sea level, the others over the ellipsoid
            if ("webkitCompassHeading" in DeviceOrientationEvent.prototype) {
                altitude += planet.terrain!.geoid.getHeightLonLat(lonLat);
            }

            lonLat.height = Math.max(lonLat.height, altitude);
        }

        // The compass shows the magnetic north, the map needs the true one
        this._declination = geomagnetism
            .model(new Date(), { allowOutOfBoundsModel: true })
            .point([lonLat.lat, lonLat.lon]).decl;

        this._lonLat = lonLat;

        window.addEventListener(ORIENTATION_EVENT, this._onOrientation as EventListener);

        this._onChange();
    }

    public stop() {
        if (!this.isCalibrated) {
            window.removeEventListener(ORIENTATION_EVENT, this._onOrientation as EventListener);
            this._lonLat = this._forward = this._compassOffset = null;
        }
    }

    public isSunUp(): boolean {
        return getSunDirection(this._lonLat!).height > 0;
    }

    /**
     * Corrects the compass by the Sun. Call it while the phone looks exactly at the Sun.
     */
    public calibrateBySun() {
        if (this._forward) {
            const heading = Math.atan2(this._forward[0], this._forward[1]) / RAD;
            this._sunCorrection = getSunDirection(this._lonLat!).azimuth - heading;
            this._useCompass = false;
            this.isCalibrated = true;

            document.addEventListener("visibilitychange", () => {
                this._useCompass = true;
                this._compassOffset = null;
            });
        }
    }

    /**
     * Puts the camera where the phone is and turns it the way the phone looks.
     */
    public applyTo(cam: PlanetCamera) {
        const planet = cam.planet;
        const eye = planet.ellipsoid.lonLatToCartesian(this._lonLat!);
        const up = planet.ellipsoid.getSurfaceNormal3v(eye);

        const ground = new Vec3();
        const height = planet.getCartesianTerrainPoint(eye, ground);

        if (height !== undefined && height < EYE_HEIGHT) {
            eye.copy(ground.addA(up.scaleTo(EYE_HEIGHT)));
        }

        const north = Vec3.proj_b_to_plane(Vec3.NORTH, up).normalize();
        const east = north.cross(up);
        const toWorld = ([e, n, u]: number[]) => east.scaleTo(e).addA(north.scaleTo(n)).addA(up.scaleTo(u));

        if (this._forward) {
            cam.set(eye, eye.add(toWorld(this._forward)), toWorld(this._up));
        } else {
            cam.set(eye, eye.add(north), up);
        }

        cam.update();
    }

    protected _onOrientation = (e: IOSOrientationEvent) => {
        if (e.alpha === null || e.beta === null || e.gamma === null) {
            return;
        }

        let alpha = e.alpha - this._declination - this._sunCorrection;

        // iPhone counts alpha from a random direction, the compass is separate
        if (e.webkitCompassHeading !== undefined) {
            alpha -= this._getCompassOffset(e, e.webkitCompassHeading);
        }

        const [x, y, z] = getPhoneAxes(alpha, e.beta, e.gamma);
        const screenAngle = screen.orientation.angle * RAD;

        this._forward = z.map((v) => -v);
        this._up = y.map((v, i) => v * Math.cos(screenAngle) + x[i] * Math.sin(screenAngle));
        this._onChange();
    };

    protected _getCompassOffset(e: IOSOrientationEvent, heading: number): number {
        const [x, y, z] = getPhoneAxes(e.alpha!, e.beta!, e.gamma!);

        const alphaHeading = (Math.abs(y[2]) < 0.7 ? Math.atan2(y[0], y[1]) : Math.atan2(-z[0], -z[1])) / RAD;
        const isClear = Math.abs(x[2] * y[2]) < 0.3 && z[2] > -0.7;
        const hasCompass = e.webkitCompassAccuracy! >= 0;

        if (this._compassOffset === null) {
            this._compassOffset = heading - alphaHeading;
        } else if (this._useCompass && hasCompass && isClear) {
            const diff = heading - alphaHeading - this._compassOffset;
            this._compassOffset += 0.05 * (diff - 360 * Math.round(diff / 360));
        }

        return this._compassOffset;
    }
}

function getPhoneAxes(alpha: number, beta: number, gamma: number): number[][] {
    const [cA, cB, cG] = [alpha, beta, gamma].map((v) => Math.cos(v * RAD));
    const [sA, sB, sG] = [alpha, beta, gamma].map((v) => Math.sin(v * RAD));

    // Right, top, front of the phone: east, north, up
    return [
        [cA * cG - sA * sB * sG, sA * cG + cA * sB * sG, -cB * sG],
        [-sA * cB, cA * cB, sB],
        [cA * sG + sA * sB * cG, sA * sG - cA * sB * cG, cB * cG]
    ];
}
