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

// The weather-map kit's incident look: blue plate with a red kicker chip, gold leader, navy pin.
const KIT = {
  ground: '#e9edf1',
  pin: '#00336f',
  pinRing: '#eec173',
  ring: '#33404dbb',
  ringLabel: '#1f2a36',
  label: '#1f2a36',
  labelHalo: '#ffffff',
  leader: '#eec173',
  plate: '#0960c5',
  plateText: '#ffffff',
  kicker: '#d73431',
  kickerText: '#ffffff',
};

export const MAP_SLOT_STARTERS: readonly MapSlotStarter[] = [
  {
    id: 'incident-fs',
    name: 'Incident full screen',
    options: {
      box: [0, 0, 1920, 1080],
      overscan: 1.05,
      looks: ['weather-map/basemap', 'street/dark-basemap'],
      pictures: { wide: true },
      pins: 1,
      pinRadius: 12,
      labels: 10,
      rings: 3,
      ringLabels: ['10 KM', '20 KM', '30 KM'],
      callout: {
        size: [380, 140],
        maxLeader: 220,
        kicker: { size: [150, 36], text: 'BREAKING' },
        sub: true,
        caps: true,
      },
      labelFont: font(26, 'none'),
      feather: 24,
      colors: { ...KIT, credit: '#1f2a36cc' },
    },
  },
  {
    id: 'incident-inset',
    name: 'Incident inset, soft edge',
    options: {
      box: [96, 600, 640, 420],
      overscan: 1.1,
      looks: ['weather-map/basemap', 'street/dark-basemap'],
      pictures: { wide: true },
      pins: 1,
      pinRadius: 10,
      labels: 5,
      rings: 2,
      callout: {
        size: [280, 104],
        maxLeader: 160,
        kicker: { size: [120, 28], text: 'BREAKING' },
        sub: true,
        caps: true,
      },
      labelFont: font(20, 'none'),
      edge: 'soft',
      feather: 96,
      colors: KIT,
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
