/* import … from './x.glsl' with { type: 'text' } */
declare module '*.glsl' {
  const source: string;
  export default source;
}
/* import … from './x.glb?url&inline': the file itself, as a data: URL */
declare module '*.glb?url&inline' {
  const url: string;
  export default url;
}
