// Checks for four AGENTS.md rules that used to be prose only (issue #280):
// keyboard avoidance, safe areas, orphan tests and journeys without a
// feature-map entry. Every function here is pure: it takes file lists and a
// `read` callback, so guidance-checks.test.mjs can run it on fixtures and on
// the repo. What each check cannot see is listed in docs/CI_GUIDANCE_CHECKS.md.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

export const TEXT_INPUT = /<TextInput\b/
// A screen shell that pads for the keyboard, or the sheet that lifts itself.
export const KEYBOARD_HANDLING = /<KeyboardAvoidingView\b|Keyboard\.addListener\(/
export const SAFE_AREA = /\buseSafeAreaInsets\(|<SafeAreaView\b/
export const TEST_FILE = /\.test\.(?:[cm]?js|jsx|ts|tsx)$/

const SOURCE_EXTENSIONS = ['.tsx', '.ts', '/index.tsx', '/index.ts']

export function readRepoFile(file) {
  try {
    return fs.readFileSync(path.join(root, file), 'utf8')
  } catch (error) {
    if (['ENOENT', 'EISDIR', 'ENOTDIR'].includes(error.code)) return null
    throw error
  }
}

// Relative import and re-export specifiers, type-only ones excluded: a type
// import renders nothing, so it can't carry the keyboard or safe-area handling.
export function relativeImports(source) {
  const specifiers = []
  const pattern = /^\s*(?:import|export)\s+(?!type\b)[^'"]*?from\s+['"](\.{1,2}\/[^'"]+)['"]/gm
  for (const match of source.matchAll(pattern)) specifiers.push(match[1])
  return specifiers
}

export function resolveImport(fromFile, specifier, read) {
  const base = path.posix.normalize(path.posix.join(path.posix.dirname(fromFile), specifier))
  for (const candidate of [base, ...SOURCE_EXTENSIONS.map((ext) => base + ext)]) {
    if (/\.tsx?$/.test(candidate) && read(candidate) !== null) return candidate
  }
  return null
}

// True when `file`, or a module it imports (transitively, relative imports
// only), matches `pattern`. Route files in app/ are thin: the screen component
// they import owns the layout, so a check on the route file alone finds nothing.
export function reaches(file, pattern, read, seen = new Set()) {
  if (seen.has(file)) return false
  seen.add(file)
  const source = read(file)
  if (source === null) return false
  if (pattern.test(source)) return true
  return relativeImports(source).some((specifier) => {
    const next = resolveImport(file, specifier, read)
    return next !== null && reaches(next, pattern, read, seen)
  })
}

function jsxTags(tree) {
  const tags = new Set()
  function visit(node) {
    if (
      (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
      ts.isIdentifier(node.tagName)
    ) {
      tags.add(node.tagName.text)
    }
    ts.forEachChild(node, visit)
  }
  visit(tree)
  return tags
}

// Follow components used as JSX tags and resolve only their named re-exports.
// Importing a button from a barrel must not give the caller its sheet's handling.
function reachesKeyboardHandling(file, source, read, exportName = '', seen = new Set()) {
  const key = `${file}:${exportName}`
  if (seen.has(key)) return false
  seen.add(key)
  if (KEYBOARD_HANDLING.test(source)) return true

  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest)
  const tags = jsxTags(tree)
  function follow(specifier, name) {
    if (!/^\.{1,2}\//.test(specifier)) return false
    const next = resolveImport(file, specifier, read)
    return next !== null && reachesKeyboardHandling(next, read(next), read, name, seen)
  }

  return tree.statements.some((statement) => {
    if (ts.isImportDeclaration(statement) && ts.isStringLiteral(statement.moduleSpecifier)) {
      const clause = statement.importClause
      if (!clause || clause.isTypeOnly) return false
      const specifier = statement.moduleSpecifier.text
      if (clause.name && tags.has(clause.name.text) && follow(specifier, 'default')) return true
      const named = clause.namedBindings
      return (
        named &&
        ts.isNamedImports(named) &&
        named.elements.some(
          ({ isTypeOnly, name, propertyName }) =>
            !isTypeOnly && tags.has(name.text) && follow(specifier, (propertyName ?? name).text)
        )
      )
    }
    if (
      exportName &&
      ts.isExportDeclaration(statement) &&
      !statement.isTypeOnly &&
      statement.moduleSpecifier &&
      ts.isStringLiteral(statement.moduleSpecifier) &&
      statement.exportClause &&
      ts.isNamedExports(statement.exportClause)
    ) {
      const specifier = statement.moduleSpecifier.text
      return statement.exportClause.elements.some(
        ({ isTypeOnly, name, propertyName }) =>
          !isTypeOnly && name.text === exportName && follow(specifier, (propertyName ?? name).text)
      )
    }
    return false
  })
}

// Files that render a text input without local handling or a rendered component
// that handles it. `exempt` maps a file to the reason a person accepted it.
export function findKeyboardGaps(files, read, exempt = {}) {
  return files.filter((file) => {
    const source = read(file)
    if (source === null || !TEXT_INPUT.test(source)) return false
    return !(file in exempt) && !reachesKeyboardHandling(file, source, read)
  })
}

export function isRouteScreen(file) {
  const name = path.posix.basename(file)
  return (
    file.startsWith('app/') &&
    file.endsWith('.tsx') &&
    !file.includes('/__tests__/') &&
    name !== '_layout.tsx' &&
    !name.startsWith('+')
  )
}

// Route screens with no safe-area handling in reach.
export function findSafeAreaGaps(files, read, exempt = {}) {
  return files.filter(
    (file) => isRouteScreen(file) && !(file in exempt) && !reaches(file, SAFE_AREA, read)
  )
}

// Tracked test files that no runner picks up, so they never run.
export function findOrphanTests(trackedFiles, ownedFiles) {
  const owned = new Set(ownedFiles)
  return trackedFiles.filter((file) => TEST_FILE.test(file) && !owned.has(file)).sort()
}

// Maestro flows the feature map does not cover. `featureDocs` maps a feature
// file name to its text. A flow is covered by a feature file with its own name
// (`sign-in.yaml` -> `sign-in.md`) or by any feature file that names its path.
export function findUnmappedFlows(flowFiles, featureDocs) {
  const docs = Object.values(featureDocs)
  return flowFiles
    .filter((flow) => {
      const name = path.posix.basename(flow).replace(/\.ya?ml$/, '')
      return !(`${name}.md` in featureDocs) && !docs.some((text) => text.includes(flow))
    })
    .sort()
}

// Repo paths with a file extension that agent-facing text names in backticks.
// Placeholders (`<name>`, globs, braces) and paths outside the repo are skipped.
export function findMissingDocPaths(text, exists) {
  const missing = new Set()
  const pattern =
    /`\/?((?:app|components|convex|docs|hooks|jest|lib|scripts|\.maestro|\.github|\.claude)\/[^`\s<>*{}]+\.[a-z]+)`/g
  for (const match of text.matchAll(pattern)) {
    if (!exists(match[1])) missing.add(match[1])
  }
  return [...missing].sort()
}

// The test fails when an entry stops being needed.
export const KEYBOARD_EXEMPT = {
  'components/feedback/FeedbackParts.tsx':
    'FeedbackField is shared by feedback sheets that wrap it in FeedbackSheetFrame',
}
// Route files with nothing to inset.
export const SAFE_AREA_EXEMPT = {
  'app/(auth)/google-save-callback.tsx': 'renders only <Redirect>',
  'app/index.tsx': 'renders only <Redirect> or the full-bleed LoadingGround',
}

// Native flows with no feature-map entry on main at bd15837d. This is a
// baseline, not an approval: whether each needs an entry is the owner's call
// (docs/CI_GUIDANCE_CHECKS.md). A new native flow must not join the list.
export const KNOWN_UNMAPPED_NATIVE_FLOWS = [
  '.maestro/native/training-science-navigation.yaml',
  '.maestro/native/workout-navigation.yaml',
]
