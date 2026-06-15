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

// Side-effect stylesheet imports (e.g. `import './globals.css'`).
declare module '*.css';
