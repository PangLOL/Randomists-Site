# Furniture layout

`public/layouts/furniture.json` is the layout the site loads on start. Placement mode writes the same shape. On a preview host (`localhost` or `*.pages.dev`) Save also stores it in `localStorage` under `randomists.furnitureLayout.v1` and downloads `furniture.json`. Commit that download over the file in `public/layouts/` when a layout should ship.

The authored lounge is not in this file. Placed props are a second layer. "Existing items" in the Furnish panel hides the authored pieces without deleting them.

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
- `assets/furniture/<file>.glb` — a file in `public/assets/furniture/`

A new GLB is picked up from that folder by the build. It does not need a code change. GLBs should be meters and Y-up.

`id` is a stable name for that placed copy. The editor generates `<name>-1`, `<name>-2`, and so on.

New props are ground items in the walk-fade shader. They stay solid behind the avatar and only dissolve when the lens is very close, and only while Walk fade is on.

## Grid

`grid.size` is `0.1` meters (10 cm).

`grid.origin` is the south end of the glazed living-room wall, in world meters: `[16.2, 0, 2.9312548828125]`. That point is `planToWorld` of the plan's minimum corner (`PLAN_MIN_X`, `PLAN_MIN_Y` in `src/homePlan.js`). The plan was flipped vertically and rotated so the glass faces west, toward the garage. Plan-right (kitchen and bedroom) is world north, which is −Z.

Snap rounds X and Z onto `origin + n * size`. Y is not snapped. A new prop is dropped at y = `0.05`, just above the house floor sheet. With snap on, yaw also locks to 15° steps. The gold cross on the overlay is this origin. One-meter lines are the darker grid; the checker is the 10 cm lattice.

The overlay is drawn from the same room rings as the walls. It is a transparent texture on the ground. It does not collide, and it is not a floor replacement.
