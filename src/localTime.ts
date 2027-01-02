import type { control } from "@openglobus/og";

/**
 * Puts the Sun marker of the timeline on the same moment as the UTC one, by the clock of the user.
 */
export function syncLocalTime(timeline: control.TimelineControl) {
    const date = timeline.model.current;

    timeline.localDateTime = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
    timeline.applyLocalDateTime();
}
