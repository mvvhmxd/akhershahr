/**
 * Tunables for the host screen (story 002, part B): the building cutaway, the camera, the
 * move-in and reveal timings. One object so they can be tuned in one place.
 * Times are seconds, distances are world units (one floor is `floorHeight` tall).
 */
export const HOST_CONFIG = {
  /** Floors in the building, numbered 1..floors from the bottom (matches the server's max players). */
  floors: 8,
  /** Height of one floor in world units. */
  floorHeight: 2,
  /** Shop/entrance level below floor 1. */
  baseHeight: 1.6,
  /** Roof and water tanks above the top floor. */
  roofHeight: 1.2,
  /** The lit flat band on each floor, as a fraction of the facade width and of a floor's height. */
  bandWidth: 0.8,
  bandHeight: 0.66,
  /** Rotation (radians) applied to the building GLB so its front faces the camera (+z). */
  glbYaw: 0,
  /** Camera field of view (degrees). */
  fov: 34,
  /** Slow pan on the building front: yaw swing (degrees) and full period. */
  panYawDeg: 7,
  panPeriod: 28,
  /** Vertical drift of the look-at point, in floors, and its period. */
  bobFloors: 0.35,
  bobPeriod: 19,
  /** Share of the screen width taken by the side panel (lobby, standings, final list). */
  panelFrac: 0.4,
  /** How long the building slides between full screen and beside the panel. */
  layoutEase: 0.9,
  /** Camera distance when zoomed on one floor, as a fraction of the full-building distance. */
  zoomDistFrac: 0.62,
  /** Move-in of one family: zoom in, lights come on, hold, zoom back out. */
  moveIn: { zoomIn: 0.9, lightAt: 0.5, hold: 1.7, zoomOut: 1.1, flicker: 0.7 },
  /** When this many families are waiting, each move-in plays `rush` times faster. */
  rushQueue: 2,
  rush: 2.2,
  /** Seconds for a floor's light to fade between levels. */
  lightFade: 0.5,
  /** Glow strength of an empty, unlit flat (0 = black). Fades out as the flat's own light comes on. */
  emptyGlow: 0.32,
  /** Light level of a flat whose player is disconnected (1 = fully lit). */
  dimLevel: 0.35,
  /** Light level of every flat while the reveal is about to light them in order. */
  revealDark: 0.08,
  /** Final reveal: pause before the first floor, time between floors, hold on the winner before the final list. */
  reveal: { delay: 1.2, step: 1.1, winnerHold: 3.2 },
  /** How long "Finish now" stays armed for the confirming second tap. */
  finishArm: 3,
  /** Colours of the 3D scene. */
  colors: {
    sky: '#221f2c', ground: '#3a332d', concrete: '#b9ab96', slab: '#8e8273', frame: '#d8cbb6',
    darkFlat: '#4b5162', warm: '#ffc47a', money: '#19c46b', neighbour: '#6b6068',
    /** Faint cool glow of an empty flat, so it reads as an empty apartment and not a hole. */
    empty: '#6f86b0',
  },
} as const

export type HostConfig = typeof HOST_CONFIG
