// Copyright (c) 2026 Michael Gevlich
// SPDX-License-Identifier: AGPL-3.0-only

import { Control, Entity, Object3d, Ray, Vector, ui } from "@openglobus/og";

const ICON_BUTTON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M7 2h3v18H7z"/><path d="M10 20h-3L18 12h4z" opacity=".55"/></svg>`;

/**
 * Button that puts a pole 10 m high and 30 cm thick on the ground in the center of the screen.
 */
export class ShadowPole extends Control {
    protected _layer = new Vector("Shadow pole", {
        scaleByDistance: [50, 10000, 1]
    });

    public override oninit() {
        const btn = new ui.Button({
            classList: ["og-map-button"],
            icon: ICON_BUTTON_SVG,
            title: "Put a pole in the center of the screen"
        });

        btn.appendTo(this.renderer!.topRightContainer());
        btn.events.on("click", this._onClick);

        this.planet!.addLayer(this._layer);
    }

    protected _onClick = () => {
        const camera = this.planet!.camera;
        const cartesian = this.planet!.getRayIntersectionTerrain(new Ray(camera.eye, camera.getForward()));

        if (cartesian) {
            this._layer.setEntities([
                new Entity({
                    name: "Shadow pole",
                    cartesian,
                    geoObject: {
                        tag: "shadow-pole",
                        object3d: Object3d.createCylinder(0.15, 0.15, 10).setColor("#ff7a1a")
                    }
                })
            ]);
        }
    };
}
