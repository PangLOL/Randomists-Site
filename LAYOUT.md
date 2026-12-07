# Furniture layout

The public lounge (`/`) loads `public/layouts/furniture.json` as a static layer. It does not read a visitor's saved layout, and it has no placement controls. A public home that each person furnishes themselves is parked until other parts of the site are further along.

Developers edit the file at `/furnish`. That page is a separate entry, and the lounge does not link to it. Open the URL directly. On a preview host (`localhost` or `*.pages.dev`) Save, on that page only, stores the layout in `localStorage` under `randomists.furnitureLayout.v1` and downloads `furniture.json`. Commit the download over `public/layouts/furniture.json` when it should ship. The lounge never applies the `localStorage` copy.

The authored lounge pieces are not in this file. Placed props are a second layer. "Existing items" on `/furnish` hides the authored pieces without deleting them.

## Shape

```json
{
  "version": 1,
  "units": "meters",
  "rotation": { "type": "euler", "order": "XYZ", "units": "radians" },
  "grid": { "size": 0.1, "origin": [16.2, 0, 2.9312548828125] },
  "props": [
    {
      "id": "sofa-1",
      "asset": "builtin:sofa",
      "position": [18.2, 0.05, 1.2],
      "rotation": [0, 1.5708, 0],
      "scale": [1, 1, 1]
    }
  ]
}
```

`version` must be `1`. `units` are meters, the same world the avatar walks in. Y is up.

`position`, `rotation`, and `scale` are three numbers each.

Rotation is an Euler XYZ in radians, Three.js's default order. `rotation.y = 0` leaves the prop's local +Z on world +Z. Positive `rotation.y` turns the prop counterclockwise when seen from above. The gold ring's tick marks local +Z. X and Z rotation are stored so a file can tilt a prop, but the ring only edits yaw.

Scale is the prop group's scale. `[1, 1, 1]` is the authored size.

## Assets

`asset` is either:

- `builtin:sofa`, `builtin:armchair`, `builtin:dining-table`, `builtin:dining-chair`, `builtin:bed`, `builtin:desk`, `builtin:office-chair`, `builtin:cabinet`, `builtin:television`, `builtin:rug`, `builtin:plant`, `builtin:fridge` — procedural stand-ins, so the mode works before real models arrive
- `assets/furniture/<file>.glb` — a loose file in `public/assets/furniture/`
- `vault.<name>` — an entry in `public/assets/furniture/vault.json`. The mesh loaded is that entry's `mesh.glb_path`. The same seating applies, so the catalog transform stays at identity unless a mesh needs a correction seating does not already do.

A new loose GLB is picked up from that folder by the build. It does not need a code change. A file named by a vault entry is listed once, under the vault id, and not again as a loose path. GLBs should be meters and Y-up. The loader sits the bounding-box bottom on the floor and centers X and Z.

`id` is a stable name for that placed copy. The editor generates `<name>-1`, `<name>-2`, and so on.

New props are ground items in the walk-in dissolve. On the lounge that dissolve stays on. On `/furnish` it stays off until Walk fade is turned on, and it stays off while the CAD camera is active.

## Grid

`grid.size` is `0.1` meters (10 cm).

`grid.origin` is the south end of the glazed living-room wall, in world meters: `[16.2, 0, 2.9312548828125]`. That point is `planToWorld` of the plan's minimum corner (`PLAN_MIN_X`, `PLAN_MIN_Y` in `src/homePlan.js`). The plan was flipped vertically and rotated so the glass faces west, toward the garage. Plan-right (kitchen and bedroom) is world north, which is −Z.

Snap rounds X and Z onto `origin + n * size`. Y is not snapped. A new prop is dropped at y = `0.05`, just above the house floor sheet. With snap on, yaw also locks to 15° steps. The gold cross on the overlay is this origin. One-meter lines are the darker grid; the checker is the 10 cm lattice.

The overlay is drawn from the same room rings as the walls. It is a transparent texture on the ground. It does not collide, and it is not a floor replacement.
