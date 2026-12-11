import type { MapSlotOptions } from './mapSlot';

/** A ready-made map slot for a 1920 × 1080 template; Studio fills the name font advances when it adds one. */
export interface MapSlotStarter {
  id: string;
  name: string;
  options: MapSlotOptions;
}

const font = (size: number, casing: 'none' | 'upper' = 'upper') => ({
  family: 'Barlow Condensed',
  weight: 800,
  size,
  trackingEm: 0.03,
  lineHeight: 1,
  casing,
  id: 'barlow-condensed-extrabold',
});

export const MAP_SLOT_STARTERS: readonly MapSlotStarter[] = [
  {
    id: 'incident-inset',
    name: 'Incident inset',
    options: {
      box: [1104, 470, 720, 450],
      overscan: 1.1,
      looks: ['weather-map/basemap', 'street/dark-basemap'],
      pictures: { wide: true },
      pins: 1,
      labels: 6,
      rings: 2,
      callout: { size: [360, 96] },
      labelFont: font(20),
      feather: 8,
    },
  },
  {
    id: 'fullscreen-locator',
    name: 'Fullscreen locator',
    options: {
      box: [0, 0, 1920, 1080],
      overscan: 1.05,
      looks: ['street/dark-basemap', 'weather-map/basemap'],
      pictures: { wide: true },
      pins: 1,
      labels: 10,
      rings: 0,
      callout: { size: [560, 128] },
      labelFont: font(30),
      feather: 24,
      colors: { ground: '#0d1117' },
    },
  },
  {
    id: 'region-map',
    name: 'Region map',
    options: {
      box: [160, 120, 1600, 840],
      overscan: 1,
      looks: ['weather-map/natural', 'weather-map/silhouette', 'weather-map/dots'],
      pictures: { regions: true },
      pins: 3,
      labels: 12,
      rings: 0,
      callout: null,
      labelFont: font(26),
      feather: 16,
      colors: { ground: '#123a5c' },
    },
  },
  {
    id: 'outline-over-video',
    name: 'Outline over video',
    options: {
      box: [0, 0, 1920, 1080],
      overscan: 1,
      looks: ['weather-map/outline'],
      pictures: {},
      pins: 2,
      labels: 8,
      rings: 1,
      callout: { size: [480, 112] },
      labelFont: font(30),
      feather: 24,
      colors: { ground: 'transparent' },
    },
  },
];
