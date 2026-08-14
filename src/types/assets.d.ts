// Asset module declarations for Vite
declare module '*.svg' {
  const src: string;
  export default src;
}

declare module '*.png' {
  const src: string;
  export default src;
}

declare module '*.jpg' {
  const src: string;
  export default src;
}

declare module '*.ico' {
  const src: string;
  export default src;
}

// Side-effect CSS imports (e.g. `import './styles.css'`) — TypeScript 6 requires
// a module declaration for side-effect imports.
declare module '*.css';
