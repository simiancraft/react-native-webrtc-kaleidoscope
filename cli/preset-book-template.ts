// The preset book `init` writes into a consumer's project root. It mirrors the
// starting book in llms.txt: blur, every packaged composite, the standalone
// background images, and two plasma shaders. Every import is a single named
// import from a package subpath so the prebuild parser
// (plugin/src/lib/preset-book.ts) can follow each image layer to its WebP.
// preset-book-template.test.ts pins the imports to the shipped exports and runs
// the parser over this text.

export const PRESET_BOOK_TEMPLATE = `// kaleidoscope.preset-book.ts: this app's preset book, scaffolded by
// \`npx react-native-webrtc-kaleidoscope init\`. This file is yours to curate;
// re-running init never overwrites it.
//
// Wire the config plugin once, then rebuild native code:
//   app.json:          { "expo": { "plugins": ["react-native-webrtc-kaleidoscope"] } }
//   app.config.ts/js:  export default { expo: { plugins: ['react-native-webrtc-kaleidoscope'] } };
//   then:              npx expo prebuild
// If your react-native-webrtc fork ships its own config plugin, list it before
// this one. Android needs minSdkVersion 24 and iOS needs a 15.0 deployment
// target; set both with expo-build-properties (the "Configure" section of the
// library's llms.txt has the full entry).
//
// The prebuild reads this file as TEXT to decide which images ship in the
// native bundle, so:
//   - keep this exact name, at the project root beside package.json;
//   - keep each image layer's \`source\` a single named import from
//     'react-native-webrtc-kaleidoscope/images/<category>/<leaf>', a
//     require('./x.webp') literal, or a const bound to one (see below); no
//     computed sources, helper functions, or re-exports;
//   - keep an image layer's \`id\` equal to its image basename;
//   - re-run \`npx expo prebuild\` after adding or deleting presets.
// To opt out of a preset, delete its entry and its now-unused import.

import type { KaleidoscopePresetBook } from 'react-native-webrtc-kaleidoscope';
// Packaged multi-layer composites. Each carries its own taxonomy and thumbnail.
import { clouds } from 'react-native-webrtc-kaleidoscope/composites/clouds';
import { corporateBlobs } from 'react-native-webrtc-kaleidoscope/composites/corporate-blobs';
import { fairyCave } from 'react-native-webrtc-kaleidoscope/composites/fairy-cave';
import { fairyGrotto } from 'react-native-webrtc-kaleidoscope/composites/fairy-grotto';
import { fairyHollow } from 'react-native-webrtc-kaleidoscope/composites/fairy-hollow';
import { nebula } from 'react-native-webrtc-kaleidoscope/composites/nebula';
import { observationDeck } from 'react-native-webrtc-kaleidoscope/composites/observation-deck';
import { simianlights } from 'react-native-webrtc-kaleidoscope/composites/simianlights';
import { underwater } from 'react-native-webrtc-kaleidoscope/composites/underwater';
import { wizardTower } from 'react-native-webrtc-kaleidoscope/composites/wizard-tower';
import { wizardTowerNight } from 'react-native-webrtc-kaleidoscope/composites/wizard-tower-night';
// Bundled background images, one subpath per image.
import { homeDark } from 'react-native-webrtc-kaleidoscope/images/home/home-dark';
import { homeLight } from 'react-native-webrtc-kaleidoscope/images/home/home-light';
import { landscapeDark } from 'react-native-webrtc-kaleidoscope/images/nature/landscape-dark';
import { landscapeLight } from 'react-native-webrtc-kaleidoscope/images/nature/landscape-light';
import { officeDark } from 'react-native-webrtc-kaleidoscope/images/office/office-dark';
import { officeLight } from 'react-native-webrtc-kaleidoscope/images/office/office-light';
import { sciFiLight } from 'react-native-webrtc-kaleidoscope/images/sci-fi/sci-fi-light';
import { oceanscapeDark } from 'react-native-webrtc-kaleidoscope/images/underwater/oceanscape-dark';

// To add your own background, bind a local WebP with an analyzable require and
// give its image layer an id equal to the file basename:
//   import { Asset } from 'expo-asset';
//   const myBg = Asset.fromModule(require('./assets/my-bg.webp')).uri;
//   ...then an entry shaped like the Backgrounds below, with id 'my-bg'.

export const presets = {
  // --- Effects / Blur: the camera blurred behind you, you sharp on top. ---
  'blur-low': {
    name: 'Low',
    taxonomy: ['Effects', 'Blur'],
    layers: [
      { id: 'blur', shader: 'blur', target: 'background', uniforms: { sigma: 1.5 } },
      { id: 'you', shader: 'direct', target: 'subject' },
    ],
  },
  'blur-medium': {
    name: 'Medium',
    taxonomy: ['Effects', 'Blur'],
    layers: [
      { id: 'blur', shader: 'blur', target: 'background', uniforms: { sigma: 3.75 } },
      { id: 'you', shader: 'direct', target: 'subject' },
    ],
  },
  'blur-high': {
    name: 'High',
    taxonomy: ['Effects', 'Blur'],
    layers: [
      { id: 'blur', shader: 'blur', target: 'background', uniforms: { sigma: 8 } },
      { id: 'you', shader: 'direct', target: 'subject' },
    ],
  },

  // --- Packaged composites, listed as-is; each brings its own taxonomy. ---
  'wizard-tower': wizardTower,
  'wizard-tower-night': wizardTowerNight,
  'observation-deck': observationDeck,
  'fairy-cave': fairyCave,
  'fairy-grotto': fairyGrotto,
  'fairy-hollow': fairyHollow,
  underwater: underwater,
  'corporate-blobs': corporateBlobs,
  clouds: clouds,
  nebula: nebula,
  simianlights: simianlights,

  // --- Backgrounds: one image (cover-fit), you composited over it. The image
  // layer's id MUST stay the image basename. ---
  'office-dark': {
    name: 'Office (Dark)',
    taxonomy: ['Backgrounds', 'Office'],
    thumbnail: officeDark,
    layers: [
      { id: 'office-dark', shader: 'image', source: officeDark },
      { id: 'you', shader: 'direct', target: 'subject' },
    ],
  },
  'office-light': {
    name: 'Office (Light)',
    taxonomy: ['Backgrounds', 'Office'],
    thumbnail: officeLight,
    layers: [
      { id: 'office-light', shader: 'image', source: officeLight },
      { id: 'you', shader: 'direct', target: 'subject' },
    ],
  },
  'home-dark': {
    name: 'Home (Dark)',
    taxonomy: ['Backgrounds', 'Home'],
    thumbnail: homeDark,
    layers: [
      { id: 'home-dark', shader: 'image', source: homeDark },
      { id: 'you', shader: 'direct', target: 'subject' },
    ],
  },
  'home-light': {
    name: 'Home (Light)',
    taxonomy: ['Backgrounds', 'Home'],
    thumbnail: homeLight,
    layers: [
      { id: 'home-light', shader: 'image', source: homeLight },
      { id: 'you', shader: 'direct', target: 'subject' },
    ],
  },
  'landscape-dark': {
    name: 'Landscape (Dark)',
    taxonomy: ['Backgrounds', 'Nature'],
    thumbnail: landscapeDark,
    layers: [
      { id: 'landscape-dark', shader: 'image', source: landscapeDark },
      { id: 'you', shader: 'direct', target: 'subject' },
    ],
  },
  'landscape-light': {
    name: 'Landscape (Light)',
    taxonomy: ['Backgrounds', 'Nature'],
    thumbnail: landscapeLight,
    layers: [
      { id: 'landscape-light', shader: 'image', source: landscapeLight },
      { id: 'you', shader: 'direct', target: 'subject' },
    ],
  },
  'sci-fi-light': {
    name: 'Sci-Fi',
    taxonomy: ['Backgrounds', 'Sci-Fi'],
    thumbnail: sciFiLight,
    layers: [
      { id: 'sci-fi-light', shader: 'image', source: sciFiLight },
      { id: 'you', shader: 'direct', target: 'subject' },
    ],
  },
  'oceanscape-dark': {
    name: 'Oceanscape',
    taxonomy: ['Backgrounds', 'Underwater'],
    thumbnail: oceanscapeDark,
    layers: [
      { id: 'oceanscape-dark', shader: 'image', source: oceanscapeDark },
      { id: 'you', shader: 'direct', target: 'subject' },
    ],
  },

  // --- Shaders: a generative GLSL field behind you; the inline-authoring
  // pattern for any shader in the catalog. ---
  'plasma-ocean': {
    name: 'Ocean',
    taxonomy: ['Shaders', 'Plasma'],
    layers: [
      {
        id: 'plasma',
        shader: 'plasma',
        uniforms: { uColorA: [0.0, 0.3, 0.6], uColorB: [0.0, 0.6, 0.6], uSpeed: 0.3, uScale: 8 },
      },
      { id: 'you', shader: 'direct', target: 'subject' },
    ],
  },
  'plasma-sunset': {
    name: 'Sunset',
    taxonomy: ['Shaders', 'Plasma'],
    layers: [
      {
        id: 'plasma',
        shader: 'plasma',
        uniforms: { uColorA: [0.9, 0.3, 0.1], uColorB: [0.8, 0.1, 0.5], uSpeed: 0.3, uScale: 8 },
      },
      { id: 'you', shader: 'direct', target: 'subject' },
    ],
  },
} as const satisfies KaleidoscopePresetBook;

export type PresetId = keyof typeof presets;
`;
