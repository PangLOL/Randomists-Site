// GL's CAD feature model, flat colours, no curb meshes.
// Y is up. The asphalt surface sits near y = -3. The access-road tip is the
// far +X/+Z end, past the pit buildings.
export const SHAJING_CAD_URL = '/assets/shajing/shajing-cad-no-curbs.glb';
// GL's placed curbs, with the pieces that sat on the asphalt moved onto the grass.
export const SHAJING_CURBS_URL = '/assets/shajing/shajing-curbs.glb';

// The garage vehicle door faces north, onto the street. The garden door
// faces east. Neither opening aims at the southeast circuit, so "garage
// direction" is taken as toward the garage itself: the road tip is the
// part of the model nearest the garage, and the road runs on southeast
// into the circuit. A half turn about Y sends the CAD tip (positive X and
// Z) toward the origin.
export const CAD_YAW = Math.PI;
// The pale disk around the garage is a 34 m plaza. The access-road tip sits
// 4 m inside that disk so the road end overlaps the garage land. Rotation
// stays a half turn; only this translation changed.
export const CAD_OFFSET = { x: 176.55, y: 3.06, z: 192.94 };

// Measured from the CAD asphalt. Tip is the far end of the access road.
// Track is the body of the circuit, on the other side of the pit buildings.
export const CAD_ROAD_TIP = { x: 156.2, y: -3, z: 170.9 };
export const CAD_TRACK_BODY = { x: -90.8, y: -3, z: -63.7 };

export const CAD_ASPHALT = new Set(['cad_11', 'cad_12']);
export const CAD_GRASS = new Set(['cad_6', 'cad_7', 'cad_8', 'cad_9']);
export const CAD_BUILDING = 'cad_5';
export const CAD_POND = 'cad_10';

// glTF baseColorFactor for the grass meshes, linear. Three stores it with
// LinearSRGBColorSpace, so this is the albedo the preview actually lights.
export const CAD_GRASS_LINEAR = [0.19607843137254902, 0.37254901960784315, 0.17254901960784313];

function linearToSrgbByte(channel) {
  const encoded = channel <= 0.0031308 ? 12.92 * channel : 1.055 * channel ** (1 / 2.4) - 0.055;
  return Math.round(Math.min(1, Math.max(0, encoded)) * 255);
}

export const CAD_GRASS_SRGB = CAD_GRASS_LINEAR.map(linearToSrgbByte);
export const CAD_GRASS_HEX = `#${CAD_GRASS_SRGB.map((byte) => byte.toString(16).padStart(2, '0')).join('')}`;

export function cadToWorld(x, y, z) {
  return [CAD_OFFSET.x - x, CAD_OFFSET.y + y, CAD_OFFSET.z - z];
}
