// Reads the plain GLB files written by robot/export.py: float positions and normals, 32 bit indices, no extensions.
import { readFileSync } from 'node:fs';
export function readGLB(file) {
  const b = readFileSync(file), n = b.readUInt32LE(12), j = JSON.parse(b.toString('utf8', 20, 20 + n)), o = 20 + n + 8, buf = b.buffer.slice(b.byteOffset + o, b.byteOffset + b.length);
  const arr = i => { const a = j.accessors[i], v = j.bufferViews[a.bufferView], T = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array }[a.componentType], k = { SCALAR: 1, VEC2: 2, VEC3: 3 }[a.type]; if (v.byteStride) throw new Error('interleaved GLB'); return new T(buf, (v.byteOffset || 0) + (a.byteOffset || 0), a.count * k); };
  const mats = j.materials.map(m => ({ name: m.name, color: m.pbrMetallicRoughness.baseColorFactor.slice(0, 3), alpha: m.pbrMetallicRoughness.baseColorFactor[3], metal: m.pbrMetallicRoughness.metallicFactor ?? 1, rough: m.pbrMetallicRoughness.roughnessFactor ?? 1 }));
  const meshes = j.meshes.map(m => m.primitives.map(p => ({ mat: p.material, lines: p.mode === 1, pos: arr(p.attributes.POSITION), nor: p.attributes.NORMAL !== undefined ? arr(p.attributes.NORMAL) : null, idx: p.indices !== undefined ? arr(p.indices) : null })));
  return { nodes: j.nodes, meshes, mats };
}
