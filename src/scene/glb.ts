import { BufferAttribute, BufferGeometry, Matrix4, Quaternion, Vector3 } from 'three';

/* Reads the models that the scripts of blender/ export: one mesh per name, positions, normals and
   indices, where a picture would fall on it, and where its origin stands, about which it can turn.
   Colours and textures are not read: scene.ts and decor.ts give the materials. Three's own loader does far more, but only answers later: here the
   scene is whole as soon as it is made, which the tests and the gallery rely on. */
interface Gltf {
  nodes: {
    name: string;
    mesh?: number;
    children?: number[];
    translation?: number[];
    rotation?: number[];
    scale?: number[];
  }[];
  meshes: { primitives: { attributes: Record<string, number>; indices: number }[] }[];
  accessors: { bufferView: number; byteOffset?: number; componentType: number; count: number }[];
  bufferViews: { byteOffset?: number; byteStride?: number }[];
}
const TYPES = { 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array } as const;

export interface Model {
  g: BufferGeometry;
  at: Vector3;
}
export function models(url: string): Record<string, Model> {
  const raw = atob(url.slice(url.indexOf(',') + 1)),
    d = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) d[i] = raw.charCodeAt(i);
  if (d.byteLength < 28) throw Error('glb: truncated header');
  const view = new DataView(d.buffer),
    magic = view.getUint32(0, true),
    ver = view.getUint32(4, true),
    size = view.getUint32(12, true);
  if (magic !== 0x46546c67 || ver !== 2 || 20 + size + 8 > d.byteLength)
    throw Error('glb: invalid file');
  const j: Gltf = JSON.parse(new TextDecoder().decode(d.subarray(20, 20 + size))),
    /* the binary chunk, past its own header */
    bin = 20 + size + 8,
    binEnd = Math.min(d.byteLength, bin + view.getUint32(20 + size, true));
  const read = (i: number, n: number) => {
    const a = j.accessors[i],
      v = a && j.bufferViews[a.bufferView],
      T = a && TYPES[a.componentType as keyof typeof TYPES];
    if (!a || !v || !T || v.byteStride) throw Error('glb: a layout this reader does not know');
    const at = bin + (v.byteOffset ?? 0) + (a.byteOffset ?? 0),
      len = a.count * n * T.BYTES_PER_ELEMENT;
    if (at < bin || at + len > binEnd) throw Error('glb: accessor out of bounds');
    return new BufferAttribute(new T(d.buffer.slice(at, at + len)), n);
  };
  return Object.fromEntries(
    j.nodes.map(({ name, mesh, children, translation, rotation, scale }) => {
      if (mesh === undefined || children || j.meshes[mesh].primitives.length > 1)
        throw Error(`glb: ${name} must be one mesh, with one material and no parent`);
      const p = j.meshes[mesh].primitives[0],
        g = new BufferGeometry();
      g.setAttribute('position', read(p.attributes.POSITION, 3));
      g.setAttribute('normal', read(p.attributes.NORMAL, 3));
      if ('TEXCOORD_0' in p.attributes) g.setAttribute('uv', read(p.attributes.TEXCOORD_0, 2));
      g.setIndex(read(p.indices, 1));
      if (rotation || scale)
        g.applyMatrix4(
          new Matrix4().compose(
            new Vector3(),
            new Quaternion(...(rotation ?? [0, 0, 0, 1])),
            new Vector3(...(scale ?? [1, 1, 1])),
          ),
        );
      return [name, { g, at: new Vector3(...(translation ?? [0, 0, 0])) }];
    }),
  );
}
