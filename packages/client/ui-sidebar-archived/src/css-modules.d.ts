/**
 * CSS Modules surface for this package's tsc pass: the client bundle's virtual
 * loader hands back a class map, and nothing else here imports `.css` directly.
 */
declare module '*.module.css' {
  const classes: Readonly<Record<string, string>>
  export default classes
}
