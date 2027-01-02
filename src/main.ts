// Copyright (c) 2026 Michael Gevlich
// SPDX-License-Identifier: AGPL-3.0-only

import "@openglobus/og/styles";
import "./style.css";
import {
    Bing,
    Globe,
    GlobusRgbTerrain,
    MapterhornTerrain,
    OpenStreetMap,
    TimeZoneProvider,
    control,
    ui
} from "@openglobus/og";
import type { Entity } from "@openglobus/og";
import dragAndDrop from "@openglobus/ext-drag-and-drop";
import { EntityEditor } from "@openglobus/ext-entity-editor";
import { EntityTree } from "@openglobus/ext-entity-tree";
import myLocation from "@openglobus/ext-my-location";
import timeZonesSrc from "../assets/tz/timezones.geojson?url";
import { syncLocalTime } from "./localTime";
import { IS_MOBILE, PhoneControl } from "./PhoneControl";
import { ShadowPole } from "./ShadowPole";

const RESOURCES_SRC = `${import.meta.env.BASE_URL}res`;

const target = document.getElementById("earth");

if (!target) {
    throw new Error("Container #earth is missing in index.html");
}

const uiContainer = document.createElement("div");
uiContainer.className = "og-ui";
document.body.appendChild(uiContainer);

const globeDialog = new ui.Dialog({
    title: "Earth",
    dock: "center",
    hideToolbar: true,
    resizable: false,
    visible: true,
    useHide: true
});

globeDialog.appendTo(uiContainer);
globeDialog.container!.appendChild(target);

const globus = new Globe({
    target,
    uiContainer,
    name: "Earth",
    terrain: [new GlobusRgbTerrain(), new MapterhornTerrain()],
    layers: [new OpenStreetMap("OpenStreetMap", { visibility: false }), new Bing("Bing Aerial", { visibility: true })],
    sun: {
        dateTime: new Date(),
        useTimeZones: true
    },
    atmosphereEnabled: true,
    transparentBackground: IS_MOBILE,
    resourcesSrc: RESOURCES_SRC,
    fontsSrc: `${RESOURCES_SRC}/fonts`,
    extensions: [myLocation, dragAndDrop]
});

new ui.DockManager({ host: uiContainer });

const timeZones = new TimeZoneProvider({ src: timeZonesSrc });

timeZones.load().then(() => {
    globus.sun.timeZoneProvider = timeZones;
});

// On a narrow screen the side windows are closed until the user opens them
const isWideScreen = window.innerWidth >= 1024;

const entityEditor = new EntityEditor({ visibility: isWideScreen });
const entityTree = new EntityTree({ entityEditor, visibility: isWideScreen });

entityEditor.events.on("select", (entity: Entity) => entityTree.addEntity(entity));

// The extensions have no option for the docking side
entityTree["_dialog"]["_dock"] = "right";
entityEditor["_dialog"]["_dock"] = "right";

const theme = new control.Theme();
const timeline = new control.TimelineControl();

timeline.events.on("changelocaltime", (isActive: boolean) => {
    if (isActive) {
        syncLocalTime(timeline);
    }
});

globus.planet.addControls([
    new ShadowPole(),
    new PhoneControl(),
    new control.LayerSwitcher(),
    theme,
    timeline,
    new control.OrthoSwitcher(),
    entityTree,
    entityEditor,
    new control.PlanetCascadeShadowMap()
]);

globus.renderer.getInnerContainer().appendChild(theme["_btn"].el!);

const loadingEl = document.getElementById("loading");

if (loadingEl) {
    const onFirstDraw = () => {
        globus.renderer.events.off("draw", onFirstDraw);
        loadingEl.remove();
    };

    globus.renderer.events.on("draw", onFirstDraw);
}
