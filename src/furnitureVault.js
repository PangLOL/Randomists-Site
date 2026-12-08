// Checked-in vault catalog (public/assets/furniture/vault.json).
// The /furnish palette lists accepted entries. Loose .glb files stay on
// the generated manifest and are not part of this schema.

// The authored sofa is the largest checked-in mesh: 33,054 triangles and
// 2,197,472 bytes. The caps are that file. A larger mesh is still refused.
export const VAULT_MAX_TRIANGLES = 33054;
export const VAULT_MAX_BYTES = 2197472;

function vec3(value) {
  return Array.isArray(value)
    && value.length === 3
    && value.every((n) => typeof n === 'number' && Number.isFinite(n));
}

export function vaultItems(data) {
  if (Array.isArray(data)) return data;
  if (data && Array.isArray(data.items)) return data.items;
  return [];
}

// Path the loader can fetch. Vault meshes live under the furniture folder.
export function vaultMeshPath(glbPath) {
  if (typeof glbPath !== 'string') return null;
  const asset = glbPath.replace(/^\//, '');
  if (!asset.startsWith('assets/furniture/') || asset.includes('..')) return null;
  if (!asset.toLowerCase().endsWith('.glb')) return null;
  return asset;
}

// Null when the entry can be listed. credit may be "" — an original model
// is the author's own work and does not need an attribution line.
export function vaultEntryError(item) {
  if (!item || typeof item !== 'object') return 'not an object';
  if (typeof item.id !== 'string' || !item.id) return 'id';
  if (typeof item.name !== 'string' || !item.name) return 'name';
  if (item.source !== 'vault_glb') return 'source';
  if (!vaultMeshPath(item.mesh?.glb_path)) return 'mesh.glb_path';
  const transform = item.transform;
  if (!transform || !vec3(transform.position) || !vec3(transform.rotation) || !vec3(transform.scale)) {
    return 'transform';
  }
  if (typeof item.material_id !== 'string' || !item.material_id) return 'material_id';
  const stats = item.stats;
  if (!stats || typeof stats !== 'object') return 'stats';
  if (!Number.isInteger(stats.triangle_count) || stats.triangle_count < 0 || stats.triangle_count > VAULT_MAX_TRIANGLES) {
    return 'triangle_count';
  }
  if (!Number.isInteger(stats.file_size_bytes) || stats.file_size_bytes < 0 || stats.file_size_bytes > VAULT_MAX_BYTES) {
    return 'file_size_bytes';
  }
  if (typeof item.license !== 'string' || !item.license) return 'license';
  if (typeof item.credit !== 'string') return 'credit';
  if (!Array.isArray(item.tags) || item.tags.some((tag) => typeof tag !== 'string')) return 'tags';
  return null;
}
