import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import ts from 'typescript'

/**
 * Animations run on the UI thread. A function called there without the 'worklet'
 * marker crashes the app, and only on a phone: the browser has one thread, so
 * nothing else notices. This follows every function an animation reaches, through
 * its imports, and holds each one to the marker.
 */
const ROOT = resolve(__dirname, '../..')
const APP_FOLDERS = ['app', 'components', 'hooks', 'lib']

/** Reanimated moves a function written straight into one of these to the UI thread by itself. */
const ANIMATION_HOOKS = new Set([
  'useAnimatedProps',
  'useAnimatedReaction',
  'useAnimatedStyle',
  'useDerivedValue',
  'useFrameCallback',
])
/** These take a function to run back on the JavaScript thread. */
const BACK_TO_JS = new Set(['runOnJS', 'scheduleOnRN'])

type Fn = ts.FunctionDeclaration | ts.FunctionExpression | ts.ArrowFunction

const isFn = (node: ts.Node): node is Fn =>
  ts.isFunctionDeclaration(node) || ts.isFunctionExpression(node) || ts.isArrowFunction(node)

function startsWithWorklet(statements: readonly ts.Statement[] | undefined): boolean {
  const first = statements?.[0]
  return (
    first !== undefined &&
    ts.isExpressionStatement(first) &&
    ts.isStringLiteral(first.expression) &&
    first.expression.text === 'worklet'
  )
}

function isMarked(fn: Fn): boolean {
  if (fn.body && ts.isBlock(fn.body) && startsWithWorklet(fn.body.statements)) return true
  return startsWithWorklet(fn.getSourceFile().statements)
}

const calledName = (call: ts.CallExpression) =>
  ts.isIdentifier(call.expression) ? call.expression.text : null

function runsOnUi(fn: Fn): boolean {
  if (isMarked(fn)) return true
  const call = fn.parent
  if (!call || !ts.isCallExpression(call) || !call.arguments.includes(fn as ts.Expression)) {
    return false
  }
  return ANIMATION_HOOKS.has(calledName(call) ?? '')
}

/** The imports that a file hands on to whoever imports it. */
function handedOn(source: ts.SourceFile): (path: string) => boolean {
  const exports = source.statements.filter(ts.isExportDeclaration)
  // `import a from './a'` and later `export { a }` or `export default a`: any import could be the one
  if (
    exports.some((node) => !node.moduleSpecifier) ||
    source.statements.some(ts.isExportAssignment)
  )
    return () => true
  const paths = exports.map((node) => (node.moduleSpecifier as ts.StringLiteral).text)
  return (path) => paths.includes(path)
}

/**
 * Resolves imports of this app's own files only: a package marks its own functions.
 *
 * Follows every import of the files it is given, and from there only what is handed on. A function
 * further away is reached through a marked one, whose file is given too: APP_FOLDERS holds every file
 * with a marker, and the test below fails if one appears outside its folders. An import that is used
 * and was not followed is reported by crashesOnUi, never passed over.
 */
function programFor(files: readonly string[], virtual: Readonly<Record<string, string>> = {}) {
  const read = (path: string) =>
    virtual[path] ?? (existsSync(path) ? readFileSync(path, 'utf8') : undefined)
  const has = (path: string) => path in virtual || ts.sys.fileExists(path)
  const options: ts.CompilerOptions = {
    noLib: true,
    types: [],
    jsx: ts.JsxEmit.Preserve,
    target: ts.ScriptTarget.Latest,
    module: ts.ModuleKind.ESNext,
  }
  const host: ts.CompilerHost = {
    ...ts.createCompilerHost(options),
    fileExists: has,
    readFile: read,
    getSourceFile: (path, version) => {
      const text = read(path)
      return text === undefined ? undefined : ts.createSourceFile(path, text, version, true)
    },
    resolveModuleNameLiterals: (names, from, _redirected, _options, source) => {
      const follows = files.includes(from) ? () => true : handedOn(source)
      return names.map(({ text }) => {
        const base = text.startsWith('.') && follows(text) ? join(dirname(from), text) : null
        const found =
          base &&
          ['.ts', '.tsx', '/index.ts', '/index.tsx'].map((end) => base + end).find((p) => has(p))
        return {
          resolvedModule: found
            ? {
                resolvedFileName: found,
                extension: found.endsWith('x') ? ts.Extension.Tsx : ts.Extension.Ts,
              }
            : undefined,
        }
      })
    },
  }
  return ts.createProgram([...files], options, host)
}

/** What a UI-thread function reaches that would crash there, as "file: function uses name". */
function crashesOnUi(program: ts.Program): { crashes: string[]; seen: Set<string> } {
  const checker = program.getTypeChecker()
  const crashes = new Set<string>()
  const seen = new Set<string>()

  const check = (root: Fn, name: string) => {
    const file = relative(ROOT, root.getSourceFile().fileName)
    const inside = (node: ts.Node) =>
      node.getSourceFile() === root.getSourceFile() && node.pos >= root.pos && node.end <= root.end
    const visit = (node: ts.Node) => {
      if (ts.isTypeNode(node)) return
      if (ts.isCallExpression(node) && BACK_TO_JS.has(calledName(node) ?? '')) {
        node.arguments.slice(1).forEach(visit)
        return
      }
      if (ts.isIdentifier(node)) {
        const isName =
          (ts.isPropertyAccessExpression(node.parent) && node.parent.name === node) ||
          (ts.isPropertyAssignment(node.parent) && node.parent.name === node)
        if (!isName) use(node)
        return
      }
      node.forEachChild(visit)
    }
    const use = (node: ts.Identifier) => {
      let symbol = ts.isShorthandPropertyAssignment(node.parent)
        ? checker.getShorthandAssignmentValueSymbol(node.parent)
        : checker.getSymbolAtLocation(node)
      const imported = symbol?.declarations?.[0]
      if (symbol && symbol.flags & ts.SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol)
      const declared = symbol?.valueDeclaration
      const calls = ts.isCallExpression(node.parent) && node.parent.expression === node
      if (!declared) {
        const from = imported && ts.findAncestor(imported, ts.isImportDeclaration)
        const path = from && ts.isStringLiteral(from.moduleSpecifier) && from.moduleSpecifier.text
        // An import of our own that leads nowhere would hide whatever is behind it
        if (path && path.startsWith('.')) crashes.add(`${file}: ${name} can't follow ${node.text}`)
        return
      }
      if (inside(declared)) return
      const fn = ts.isVariableDeclaration(declared) ? declared.initializer : declared
      if (fn && isFn(fn)) {
        if (!runsOnUi(fn)) crashes.add(`${file}: ${name} uses ${node.text}`)
      } else if (calls) {
        crashes.add(`${file}: ${name} calls ${node.text}, which isn't a plain function`)
      }
    }
    seen.add(name)
    root.body?.forEachChild(visit)
    if (root.body && ts.isIdentifier(root.body)) use(root.body)
  }

  const nameOf = (fn: Fn) => {
    if (fn.name) return fn.name.text
    const holder = ts.findAncestor(fn, ts.isVariableDeclaration)
    return holder && ts.isIdentifier(holder.name) ? holder.name.text : 'an inline function'
  }
  for (const source of program.getSourceFiles()) {
    const find = (node: ts.Node) => {
      // What is inside one of these is checked with it
      if (isFn(node) && runsOnUi(node)) check(node, nameOf(node))
      else node.forEachChild(find)
    }
    find(source)
  }
  return { crashes: [...crashes].sort(), seen }
}

const filesWithMarkers = (folders: string[]): string[] =>
  folders.flatMap((folder) =>
    readdirSync(join(ROOT, folder), { recursive: true, encoding: 'utf8' })
      .filter((path) => /\.tsx?$/.test(path) && !/__tests__|\.web\.tsx?$/.test(path))
      .map((path) => join(ROOT, folder, path))
      .filter((path) =>
        /'worklet'|useAnimated|useDerivedValue|useFrameCallback/.test(readFileSync(path, 'utf8'))
      )
  )

describe('functions that run on the UI thread', () => {
  it('only use functions that can run there too', () => {
    const { crashes, seen } = crashesOnUi(programFor(filesWithMarkers(APP_FOLDERS)))
    expect(crashes).toEqual([])
    const starts = ['drawMark', 'drawLines', 'inkInChalk', 'strokeWithNib', 'waitBarSpan', 'rgba']
    expect(starts.filter((name) => !seen.has(name))).toEqual([])
  })

  it('live only in the folders that are read', () => {
    expect(filesWithMarkers(['assets', 'convex', 'types'])).toEqual([])
  })

  const crashesIn = (screen: string, helpers = '') =>
    crashesOnUi(
      programFor(['/a/screen.ts'], {
        '/a/screen.ts': screen,
        '/a/helpers.ts': helpers,
        '/a/barrel.ts': "export { far } from './helpers'",
        '/a/fallback.ts': "import { far } from './helpers'\nexport default far",
        '/a/through.ts': "import { far } from './helpers'\nexport { far }",
      })
    ).crashes.map((crash) => crash.replace(/^.*screen\.ts: /, ''))

  it.each([
    [
      'an imported function',
      "import { plain } from './helpers'\nfunction draw() { 'worklet'; plain() }",
      'export function plain() {}',
      ['draw uses plain'],
    ],
    [
      'an arrow function',
      "const plain = () => 1\nconst draw = () => { 'worklet'; return plain() }",
      '',
      ['draw uses plain'],
    ],
    [
      'an animation hook',
      'const plain = () => 1\nconst style = useAnimatedStyle(() => ({ width: plain() }))',
      '',
      ['style uses plain'],
    ],
    [
      'a function handed on',
      "function plain() {}\nfunction draw(each: any) { 'worklet'; each(plain) }",
      '',
      ['draw uses plain'],
    ],
    [
      'an import that leads nowhere',
      "import { gone } from './nowhere'\nfunction draw() { 'worklet'; gone() }",
      '',
      ["draw can't follow gone"],
    ],
    [
      'a function handed on by another file',
      "import { far } from './barrel'\nfunction draw() { 'worklet'; far() }",
      'export function far() {}',
      ['draw uses far'],
    ],
    [
      'a function imported and then exported as the default',
      "import far from './fallback'\nfunction draw() { 'worklet'; far() }",
      'export function far() {}',
      ['draw uses far'],
    ],
    [
      'a function imported and then handed on',
      "import { far } from './through'\nfunction draw() { 'worklet'; far() }",
      'export function far() {}',
      ['draw uses far'],
    ],
    [
      'nothing, when all are marked, its own, or sent back to JavaScript',
      `import { marked } from './helpers'
function plain() {}
function draw(each: any) { 'worklet'; const own = () => 1; own(); marked(); each(); runOnJS(plain)() }`,
      "export function marked() { 'worklet' }",
      [],
    ],
  ])('finds %s', (_what, screen, helpers, expected) => {
    expect(crashesIn(screen, helpers)).toEqual(expected)
  })
})
