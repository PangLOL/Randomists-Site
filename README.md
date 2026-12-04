# Randomists

A local Three.js prototype of the Randomists open-world portfolio: a small showroom scene with a placeholder GT coupe you can orbit with the mouse.

## Run locally

```bash
npm install && npm run dev
```

Then open the URL Vite prints (usually http://localhost:5173).

## What you are looking at

- A saturated Dreamcast VMU / BIOS-inspired sky, a ground plane, and a simple GT-coupe stand-in built from boxes and cylinders.
- Drag with the mouse (or drag on a touch screen) to orbit the car.
- The wordmark and logo mark sit in the HUD in the top-left corner.

This is not a finished world and it is not a shipped game. It is a starting scaffold for the portfolio site.

## Where to change colors and logos

Edit the block labeled **BRAND COLORS AND LOGO ASSETS — edit these.** at the top of `src/main.js`. Matching CSS variables live at the top of `src/style.css`. Logo files are in `public/assets/`.

The photo in `public/assets/reference/dreamcast-vmu-menu.jpg` is an aesthetic reference only. Do not use it as the site logo.

## On-screen controls

The Game Boy-style D-pad, A, and B in the corners are a visual stub only. They are laid out and styled, but they are not connected to driving or the camera.

## Build

```bash
npm run build
```

The static output goes to `dist/`, ready for a later host such as Cloudflare Pages. This project does not deploy anything on its own.
