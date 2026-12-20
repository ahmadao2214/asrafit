import fs from 'node:fs'
import path from 'node:path'

// Match the default issuer of convex-test's withIdentity. Suites exercising
// provider changes override these deployment settings explicitly.
process.env.CLERK_JWT_ISSUER_DOMAIN = 'https://convex.test'
// Open to athletes, as a deployment serving normal traffic is set explicitly.
process.env.IDENTITY_CUTOVER_PAUSED = '0'
process.env.IDENTITY_CUTOVER_ACCESS = 'open'

// convex-test loads Convex functions from a map of path -> loader. Under Vite
// that map comes from `import.meta.glob("../**/*.ts")`; Jest has no glob
// import, so this walks convex/ and builds the same map with require().
type ModuleMap = Record<string, () => Promise<any>>

const convexDir = path.resolve(__dirname, '../convex')

function walk(dir: string, files: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walk(full, files)
    else if (entry.name.endsWith('.ts')) files.push(full)
  }
  return files
}

export function convexModules(): ModuleMap {
  const modules: ModuleMap = {}
  for (const file of walk(convexDir)) {
    // Keys keep the "convex/" prefix; convex-test strips everything up to
    // "_generated" to find the module root.
    const key = path.relative(path.dirname(convexDir), file).split(path.sep).join('/')
    modules[key] = () => Promise.resolve(require(file))
  }
  return modules
}
