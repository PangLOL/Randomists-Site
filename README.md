# Randomists

A playable Three.js slice of the Randomists open-world portfolio. You start on foot in the garage, in third person, and can walk through the garden into the house or out onto the map.

## Run locally

```bash
npm install && npm run dev
```

Then open the URL Vite prints (usually http://localhost:5173). On a phone, use the same URL on your local network.

## How to play

The on-screen pad, A, and B are enough. A keyboard is optional, not required.

- Pad or WASD: move only. The camera does not turn with movement.
- Look: click-drag the view on a computer, or drag with a second finger on a phone. The pad and the look drag work at the same time.
- Scroll or pinch zooms the camera in and out. The page itself does not zoom.
- Map, in the upper left, stays clickable.
- In the car the camera sits behind the trunk. The same drag looks around it, whichever way you steer.
- A: use whatever you walked up to. In the car, A also accelerates.
- B: sprint on foot, brake in the car.
- Exit: leave the car anywhere and keep walking.

The lounge is not a furniture editor. Layout authoring is at `/furnish`, which is not linked from the walk HUD. That page places stand-ins (or a GLB dropped in `public/assets/furniture/`), snaps to the 10 cm plan grid, and can hide walls. Save JSON downloads the layout and, on a preview host, reloads it on `/furnish` only. The format is in `LAYOUT.md`. A public home that each visitor furnishes is parked.

Dog-cycle posing is at `/dog-cycle`. That page is a separate entry, and the lounge does not link to it. Open the URL directly. The skeleton has a dual-joint chest and hip, a root–knee–ankle–paw chain on each leg, and a segmented tail on the hip. Idle, walk, run, and sit each keep their own frames. Export JSON stores bone names and local transforms; Import loads that file back.

Walk up to the bench (or the dining table in the house) and open **Pre-battle**. Pick a build — street, rally, or time attack — and equip it. The coupe swaps body panels, suspension, tires, aero, and engine hardware, and the stat bars update before you drive. Then walk up to the car and enter it.

The three build plinths are along the south side of the garage. The east door opens onto a garden. Across the garden, the living-room wall is a glass sliding door. The house behind it follows the floor plan: living room, narrow toilet, kitchen, bath, and bedroom. Rest on the sofa or the bed.

Outside, the square map matches the layout reference: garage and home in the center, city streets to the north (video), elevated hills to the southwest (gadgets), and a flat Suzuka-style circuit of about 1.5 km to the southeast (games). It is not a Nürburgring layout. Dark walls bound the square.

## Where to change colors and logos

Edit **BRAND COLORS AND LOGO ASSETS** in `src/brand.js`. Matching CSS variables live at the top of `src/style.css`. Logo files are in `public/assets/`.

The photo in `public/assets/reference/dreamcast-vmu-menu.jpg` is an aesthetic reference only. Do not use it as the site logo.

## Build

```bash
npm run build
```

The static output goes to `dist/`. This project does not deploy anything on its own.

## Credits

Prelude model based on “Honda Prelude SiR BB4” by DoNNy ST*R (3D Warehouse). Honda marks belong to their owners.
