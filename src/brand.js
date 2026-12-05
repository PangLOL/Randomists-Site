// ============================================================
// BRAND COLORS AND LOGO ASSETS — edit these.
// ------------------------------------------------------------
// All brand colors and logo file paths live in this one block
// so you can change them without hunting through the file.
//
// Logo files are in public/assets/. Paths start with /assets/
// because Vite serves that folder at the site root.
//
//   markDark   — colorful punctuation-and-figure mark on black
//   markLight  — the same mark on white
//   markClay   — 3D clay version on a blue-to-purple gradient
//   wordmark   — black serif "RANDOMiSTS" (lowercase i)
//
// The Dreamcast VMU menu photo in public/assets/reference/ is
// an aesthetic reference only. Do not use it as the site logo.
//
// These are the scaffold brand hexes (the HUD and the gold coupe).
// A measured set exists (gold #F2CE56, cyan #00AEE0, magenta #C635B4,
// pink #E6325E, green #63A557) and is close to the values below.
// The world keeps this scaffold palette so the hero coupe does not shift.
// ============================================================
export const BRAND = {
  hashMagenta: '#D946EF',
  atCyan: '#00B4E6',
  bangGreen: '#3DDC84',
  questionPink: '#F43F8C',
  figureGold: '#F5C518',
  wordmarkBlack: '#111111',
  clayTop: '#6B8CFF',
  clayBottom: '#5B4DC7',

  // Sky colors inspired by the Sega Dreamcast VMU / BIOS menu:
  // soft but saturated sky blue, with a hint of lavender at the horizon.
  skyTop: '#9DE0FF',
  skyMid: '#6BB8F5',
  skyHorizon: '#8A9EF0',
  skyBottom: '#7B7AE0',

  logos: {
    markDark: '/assets/logo-mark-dark.jpg',
    markLight: '/assets/logo-mark-light.jpg',
    markClay: '/assets/logo-mark-clay.jpg',
    wordmark: '/assets/wordmark.jpg',
  },
};
