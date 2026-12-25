/* import … from './x.glsl' with { type: 'text' } */
declare module '*.glsl' {
  const source: string;
  export default source;
}
/* import … from './x.glb?url&inline' : le fichier lui-même, en URL data: */
declare module '*.glb?url&inline' {
  const url: string;
  export default url;
}
