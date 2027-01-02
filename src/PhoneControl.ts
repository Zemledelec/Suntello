// Copyright (c) 2026 Michael Gevlich
// SPDX-License-Identifier: AGPL-3.0-only

import { Control, Projector, ui } from "@openglobus/og";
import type { PlanetCamera, Vec3, control } from "@openglobus/og";
import { syncLocalTime } from "./localTime";
import { PhoneSensors, RAD } from "./PhoneSensors";

const ICON_BUTTON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M9 4h6a1.5 1.5 0 0 1 1.5 1.5v13A1.5 1.5 0 0 1 15 20H9a1.5 1.5 0 0 1-1.5-1.5v-13A1.5 1.5 0 0 1 9 4zm.5 2v11h5V6z"/><path d="M5 7.5 1 12l4 4.500zM19 7.5l4 4.500-4 4.500z"/></svg>`;
const ICON_VIDEO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M17 10.500V7a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-3.500l4 4v-11z"/></svg>`;
const ICON_PROJECTOR_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M2 9h5l3 1.500v3L7 15H2z"/><path d="M12 10.500 22 5v14l-10-5.500z" opacity=".55"/></svg>`;

export const IS_MOBILE = matchMedia("(pointer: coarse)").matches;

const PHONE_CAMERA_ANGLE = 67;

/**
 * Buttons for the phone: turn the map with the phone, show the video of its camera through the map,
 * or leave the map free and show on it where the phone looks.
 */
export class PhoneControl extends Control {
    protected _btn = new ui.ToggleButton({
        classList: ["og-map-button"],
        icon: ICON_BUTTON_SVG,
        title: "Look around with the phone"
    });

    protected _videoBtn = new ui.ToggleButton({
        classList: ["og-map-button"],
        icon: ICON_VIDEO_SVG,
        title: "Augmented reality"
    });

    protected _projectorBtn = new ui.ToggleButton({
        classList: ["og-map-button"],
        icon: ICON_PROJECTOR_SVG,
        title: "Show position on the map"
    });

    protected _sensors = new PhoneSensors(() => this._projector && this.renderer!.requestRedraw());

    protected _projector: Projector | null = null;

    protected _savedCam: Vec3[] | null = null;
    protected _savedViewAngle = 0;

    protected _video: HTMLVideoElement | null = null;
    protected _opacityInput: HTMLInputElement | null = null;
    protected _calibrationEl: HTMLElement | null = null;

    public override oninit() {
        //
        // Only phones and tablets have the sensors
        //
        if (IS_MOBILE) {
            const container = this.renderer!.topRightContainer();

            this._btn.appendTo(container);
            this._btn.events.on("change", (isActive: boolean) => {
                if (!isActive) {
                    this._videoBtn.setActive(false);
                }
                this._switch(this._btn);
            });

            this._videoBtn.appendTo(container);
            this._videoBtn.events.on("change", (isActive: boolean) => {
                if (isActive) {
                    this._startVideo();
                } else {
                    this._stopCalibration();
                    this._stopVideo();
                }
            });

            this._projectorBtn.appendTo(container);
            this._projectorBtn.events.on("change", () => this._switch(this._projectorBtn));

            this._update();
        }
    }

    protected async _switch(btn: ui.ToggleButton) {
        if (btn.isActive && !this._projector) {
            try {
                await this._sensors.start(this.planet!);
            } catch (err) {
                btn.setActive(false);
                alert(`The phone sensors are not available: ${(err as Error).message}`);
                return;
            }

            if (!this._projector) {
                this._start();
            }
        }

        if (!this._btn.isActive && !this._projectorBtn.isActive) {
            this._stop();
        }

        this._update();
    }

    protected _start() {
        this._projector = new Projector({
            depthCamera: {
                planet: this.planet!,
                near: 1,
                far: 10000
            },
            color: [1, 1, 1],
            renderMode: "light"
        });

        this.renderer!.projectors.add(this._projector);
        this.renderer!.events.on("predraw", this._onPredraw);
    }

    protected _stop() {
        this._sensors.stop();

        if (this._projector) {
            this.renderer!.events.off("predraw", this._onPredraw);
            this.renderer!.projectors.remove(this._projector);
            this._projector = null;
        }
    }

    protected _update() {
        //
        // The projector is hidden while the map turns with the phone, the video is only for that time
        //
        const isFollowing = !!this._projector && this._btn.isActive;
        const cam = this.planet!.camera;

        this._videoBtn.preventClick = !isFollowing;
        this._videoBtn.el!.classList.toggle("phone-button-disabled", !isFollowing);

        this._projectorBtn.preventClick = isFollowing;
        this._projectorBtn.el!.classList.toggle("phone-button-disabled", isFollowing);
        document.querySelector(".og-mylocation-button")?.classList.toggle("phone-button-disabled", isFollowing);

        if (this._projector) {
            this._projector.enabled = !isFollowing;
            this._projector.depthCamera.enabled = !isFollowing;
            this._projector.depthCamera.showFrustum = !isFollowing;
        }

        if (isFollowing && !this._savedCam) {
            cam.stopFlying();
            this.renderer!.setOrthographicProjection(false);
            this._savedCam = [cam.eye.clone(), cam.eye.add(cam.getForward()), cam.getUp()];
            this._videoBtn.setActive(true);
            this._startCalibration();
        } else if (!isFollowing && this._savedCam) {
            const [eye, look, up] = this._savedCam;
            this._savedCam = null;
            cam.set(eye, look, up);
            cam.update();
        }

        this.renderer!.requestRedraw();
    }

    protected _startCalibration() {
        //
        // The compass can be wrong by tens of degrees, so the user shows once where the real Sun is
        //
        if (this._sensors.isCalibrated || !this._sensors.isSunUp()) {
            return;
        }

        const el = document.createElement("div");
        el.className = "phone-calibration";
        el.innerHTML = `<div class="phone-calibration-cross"></div>
            <div class="phone-calibration-message">
                <p>Point the cross at the real Sun and press Apply</p>
                <button>Apply</button>
                <button>Cancel</button>
            </div>`;

        const buttons = el.querySelectorAll("button");

        buttons[0].addEventListener("click", () => {
            this._sensors.calibrateBySun();
            this._setCurrentTime();
            this._stopCalibration();
        });
        buttons[1].addEventListener("click", () => this._stopCalibration());

        this.renderer!.getInnerContainer().append(el);
        this._calibrationEl = el;
    }

    protected _stopCalibration() {
        this._calibrationEl?.remove();
        this._calibrationEl = null;
    }

    protected _setCurrentTime() {
        //
        // The Sun of the map must stand where the real one is, in the local time mode too
        //
        const timeline = this.renderer!.controls.timeline as control.TimelineControl;
        const now = new Date();
        const halfRange = timeline.model.range / 2;

        timeline.model.set(new Date(now.getTime() - halfRange), new Date(now.getTime() + halfRange));
        timeline.model.current = now;

        if (this.planet!.sun!.localDateTime) {
            syncLocalTime(timeline);
        }
    }

    protected _onPredraw = () => {
        if (this._savedCam) {
            this.planet!.camera.stopFlying();
            this._fitViewAngle();
            this._sensors.applyTo(this.planet!.camera);
        } else {
            this._fitProjector();
            this._sensors.applyTo(this._projector!.depthCamera.camera as PlanetCamera);
        }
    };

    protected _fitProjector() {
        const cam = this._projector!.depthCamera.camera;
        const isPortrait = window.innerHeight > window.innerWidth;
        const shortAngle = (2 * Math.atan((Math.tan((PHONE_CAMERA_ANGLE / 2) * RAD) * 9) / 16)) / RAD;

        cam.setViewportSize(isPortrait ? 9 : 16, isPortrait ? 16 : 9);
        cam.setViewAngle(isPortrait ? PHONE_CAMERA_ANGLE : shortAngle);
    }

    protected async _startVideo() {
        const stream = await navigator.mediaDevices
            .getUserMedia({
                video: {
                    facingMode: "environment",
                    width: { ideal: 1920 },
                    height: { ideal: 1080 }
                }
            })
            .catch(() => null);

        if (!stream) {
            this._videoBtn.setActive(false);
            alert("Can't show the video: the camera is not available");
            return;
        }

        // Switched off while waiting
        if (!this._videoBtn.isActive || this._video) {
            stream.getTracks().forEach((track) => track.stop());
            return;
        }

        const video = document.createElement("video");
        video.className = "phone-video";
        video.muted = true;
        video.playsInline = true;
        video.autoplay = true;
        video.srcObject = stream;

        const input = document.createElement("input");
        input.className = "phone-opacity";
        input.type = "range";
        input.min = "0";
        input.max = "1";
        input.step = "0.01";
        input.value = "0.5";
        input.title = "Map opacity";
        input.addEventListener("input", () => (this.renderer!.frameOpacity = Number(input.value)));

        this.renderer!.getInnerContainer().prepend(video);
        this.renderer!.getInnerContainer().append(input);
        this.renderer!.frameOpacity = Number(input.value);

        this._savedViewAngle = this.planet!.camera.getViewAngle();
        this._video = video;
        this._opacityInput = input;

        this._update();
    }

    protected _stopVideo() {
        if (this._video) {
            (this._video.srcObject as MediaStream).getTracks().forEach((track) => track.stop());
            this._video.remove();
            this._opacityInput!.remove();
            this._video = this._opacityInput = null;

            this.planet!.camera.setViewAngle(this._savedViewAngle);
            this.renderer!.frameOpacity = 1;
            this._update();
        }
    }

    protected _fitViewAngle() {
        if (this._video?.videoWidth) {
            const cam = this.planet!.camera;
            const width = this._video.videoWidth;
            const height = this._video.videoHeight;

            const scale = Math.max(cam.width / width, cam.height / height);
            const focus = (scale * Math.max(width, height)) / Math.tan((PHONE_CAMERA_ANGLE / 2) * RAD);
            const viewAngle = (2 * Math.atan(cam.height / focus)) / RAD;

            if (viewAngle !== cam.getViewAngle()) {
                cam.setViewAngle(viewAngle);
            }
        }
    }
}
