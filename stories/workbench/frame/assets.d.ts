// Vite turns `import src from 'file?url'` into the file's served URL.
declare module '*?url' {
  const src: string
  export default src
}
