# Furniture models

Drop a `.glb` in this folder and refresh the site. The palette lists it on its own. No source change.

Models should be meters, Y up, facing local +Z. The loader sits the bottom of the bounding box on the floor and centers X and Z. The layout file stores that placed transform, not the file's original origin.

Checked-in pieces live in `vault.json`. The editor lists each accepted entry by its id and loads `mesh.glb_path`. A file named there is not listed a second time as a loose model. Seating still puts the bounding box on the floor, so the catalog transform stays at identity unless the mesh needs a correction seating does not already do. `material_id` is recorded and not applied; the GLB keeps its own materials.

The authored lounge, bedroom, and kitchen pieces stay in the scene. These files are an extra layer.
