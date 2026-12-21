/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

declare module '*.m4a' {
  const src: string;
  export default src;
}
