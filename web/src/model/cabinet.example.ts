/** An invented cabinet for the tests: 600 × 900 × 250 with a roof that sticks out, and a second door. */
import type { Cabinet, CabinetPictures } from "./types";

export const exampleCabinet = (): Cabinet => ({
  id: "0a0a0a0a-0000-4000-8000-000000000001",
  brand: "ACME", series: "EX", model: "EX-06", type: "wall",
  width_mm: 600, height_mm: 900, depth_mm: 250,
  geometry: {
    body: { width_mm: 600, height_mm: 901, depth_mm: 250 },
    views: {
      front: { x_mm: -10, y_mm: -20, width_mm: 620, height_mm: 921 },
      door2: { x_mm: 0, y_mm: 0, width_mm: 600, height_mm: 901 },
      inner: { x_mm: 0, y_mm: 0, width_mm: 600, height_mm: 901 },
      right: { x_mm: -25, y_mm: 0, width_mm: 275, height_mm: 901 },
    },
    panel: { x_mm: 25, y_mm: 50, width_mm: 550, height_mm: 800 },
    nuts: [[20, 13], [530, 13], [20, 787], [530, 787]].map(([x_mm, y_mm]) => ({ x_mm, y_mm, d_mm: 14 })),
    side_area: { x_mm: 25, y_mm: 30, width_mm: 225, height_mm: 850 },
    drawn: [{ description: "FAN", qty: 1 }],
  },
});

export const examplePictures = (): CabinetPictures => ({
  front: "M0 0H600V901H0Z M-10 -20L610 -20", door2: "M0 0H600V901H0Z", inner: "M25 50h550v800h-550z", right: "M0 0H250V901H0Z",
});
