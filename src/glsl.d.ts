/* import … from './x.glsl' with { type: 'text' } */
declare module '*.glsl' {
  const source: string;
  export default source;
}
