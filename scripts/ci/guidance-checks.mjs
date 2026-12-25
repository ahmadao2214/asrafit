// Checks for AGENTS.md rules (issue #280): keyboard
// avoidance, safe areas, orphan tests, journeys without a feature-map entry and
// no spinners. Every function here is pure: it takes file lists and a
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
// useWindowInsets (hooks/) is the window's own insets, for a sheet or overlay above the offline line.
export const SAFE_AREA = /\buse(?:SafeArea|Window)Insets\(|<SafeAreaView\b/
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

function resolveImport(fromFile, specifier, read) {
  const base = path.posix.normalize(path.posix.join(path.posix.dirname(fromFile), specifier))
  for (const candidate of [base, ...SOURCE_EXTENSIONS.map((ext) => base + ext)]) {
    if (/\.tsx?$/.test(candidate) && read(candidate) !== null) return candidate
  }
  return null
}

// Collect real JSX tags and calls. Comments and strings carry no layout evidence.
function renderedNames(body, tree, handling) {
  const tags = new Set()
  const shadowed = new Set()
  const values = new Map()
  function collect(node) {
    if (
      (ts.isVariableDeclaration(node) ||
        ts.isParameter(node) ||
        ts.isBindingElement(node) ||
        ts.isFunctionDeclaration(node)) &&
      node.name &&
      ts.isIdentifier(node.name)
    ) {
      shadowed.add(node.name.text)
      if (ts.isVariableDeclaration(node) && node.initializer)
        values.set(node.name.text, node.initializer)
    }
    if (ts.isCallExpression(node)) {
      const callee = node.expression.getText(tree)
      if (callee === 'Keyboard.addListener') handling.add(KEYBOARD_HANDLING)
      if (callee === 'useSafeAreaInsets' || callee === 'useWindowInsets') handling.add(SAFE_AREA)
    }
    ts.forEachChild(node, collect)
  }

  // Only follow JSX from the render result. A value created for logging or
  // left over from a refactor must not supply layout handling.
  const seen = new Set()
  function render(node) {
    if (seen.has(node)) return
    seen.add(node)
    if (ts.isIdentifier(node)) {
      if (values.has(node.text)) render(values.get(node.text))
      return
    }
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      if (ts.isIdentifier(node.tagName)) tags.add(node.tagName.text)
      render(node.attributes)
      return
    }
    if (ts.isJsxClosingElement(node)) return
    if (ts.isJsxAttribute(node)) {
      if (node.initializer) render(node.initializer)
      return
    }
    if (ts.isPropertyAccessExpression(node)) return render(node.expression)
    if (ts.isFunctionLike(node) && node.body) return render(node.body)
    if (ts.isBlock(node)) return returns(node)
    ts.forEachChild(node, render)
  }
  function returns(node) {
    if (ts.isFunctionLike(node)) return
    if (ts.isReturnStatement(node)) {
      if (node.expression) render(node.expression)
      return
    }
    ts.forEachChild(node, returns)
  }

  while (
    ts.isParenthesizedExpression(body) ||
    (ts.isCallExpression(body) &&
      ['memo', 'React.memo', 'forwardRef', 'React.forwardRef'].includes(
        body.expression.getText(tree)
      ) &&
      body.arguments.length)
  ) {
    body = ts.isParenthesizedExpression(body) ? body.expression : body.arguments[0]
  }
  if (ts.isIdentifier(body)) tags.add(body.text)
  else {
    collect(body)
    render(body)
  }
  for (const name of shadowed) tags.delete(name)
  return tags
}

// Index top-level component bodies separately. A sibling can only contribute
// handling if this component renders it.
function componentBodies(tree) {
  const locals = new Map()
  const roots = new Map()
  for (const statement of tree.statements) {
    const has = (kind) => statement.modifiers?.some((m) => m.kind === kind)
    const add = (name, node) => {
      if (name) locals.set(name, node)
      if (has(ts.SyntaxKind.ExportKeyword))
        roots.set(has(ts.SyntaxKind.DefaultKeyword) ? 'default' : name, node)
    }
    if (ts.isFunctionDeclaration(statement)) add(statement.name?.text, statement)
    if (ts.isVariableStatement(statement)) {
      for (const decl of statement.declarationList.declarations) {
        if (ts.isIdentifier(decl.name) && decl.initializer) add(decl.name.text, decl.initializer)
      }
    }
    if (
      ts.isExportDeclaration(statement) &&
      !statement.moduleSpecifier &&
      !statement.isTypeOnly &&
      statement.exportClause &&
      ts.isNamedExports(statement.exportClause)
    ) {
      for (const binding of statement.exportClause.elements) {
        if (!binding.isTypeOnly) roots.set(binding.name.text, binding.propertyName ?? binding.name)
      }
    }
    if (ts.isExportAssignment(statement)) roots.set('default', statement.expression)
    if (ts.isExpressionStatement(statement)) roots.set(statement.pos, statement)
  }

  return [...roots].map(([name, root]) => {
    const tags = new Set()
    const handling = new Set()
    const bodies = new Set([root])
    for (const body of bodies) {
      for (const tag of renderedNames(body, tree, handling)) {
        if (locals.has(tag)) bodies.add(locals.get(tag))
        else tags.add(tag)
      }
    }
    if (tags.has('KeyboardAvoidingView')) handling.add(KEYBOARD_HANDLING)
    if (tags.has('SafeAreaView')) handling.add(SAFE_AREA)
    return { name, tags, handling }
  })
}

/** A wait a screen shows for a moment. Its own insets say nothing about the screen that follows. */
const WAITS = new Set(['LoadingScreen'])

// Follow only JSX references from the selected export and named re-exports.
function reachesRenderedComponent(file, source, pattern, read, exportName, seen = new Set()) {
  const key = `${file}:${exportName}`
  if (source === null || seen.has(key)) return false
  seen.add(key)
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest)
  const component = componentBodies(tree).find((body) => body.name === exportName)
  if (component?.handling.has(pattern)) return true
  const tags = component?.tags ?? new Set()
  function follow(specifier, name) {
    if (WAITS.has(name)) return false
    if (!/^\.{1,2}\//.test(specifier)) return false
    const next = resolveImport(file, specifier, read)
    return next !== null && reachesRenderedComponent(next, read(next), pattern, read, name, seen)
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

function jsxInput(node) {
  if (
    (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
    ts.isIdentifier(node.tagName) &&
    node.tagName.text === 'TextInput'
  )
    return true
  return ts.forEachChild(node, jsxInput)
}

// Files that render a text input without local handling or a rendered component
// that handles it. `exempt` maps a file to the reason a person accepted it.
export function findKeyboardGaps(files, read, exempt = {}) {
  return files.filter((file) => {
    const source = read(file)
    if (source === null || !TEXT_INPUT.test(source)) return false
    if (file in exempt) return false
    const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest)
    const inputs = componentBodies(tree).filter(({ tags }) => tags.has('TextInput'))
    // Flag inputs we could not trace to a component, too.
    return (
      (!inputs.length && jsxInput(tree)) ||
      inputs.some(
        ({ name }) => !reachesRenderedComponent(file, source, KEYBOARD_HANDLING, read, name)
      )
    )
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
    (file) =>
      isRouteScreen(file) &&
      !(file in exempt) &&
      !reachesRenderedComponent(file, read(file), SAFE_AREA, read, 'default')
  )
}

/**
 * Files that name a platform spinner: Tamagui's `Spinner` or React Native's
 * `ActivityIndicator`, imported, renamed or reached through a namespace. The
 * app's one loading animation is in components/loading. Comments and strings
 * don't count.
 */
export function findSpinners(files, read) {
  return files.filter((file) => {
    const source = read(file)
    if (source === null || !/Spinner|ActivityIndicator/.test(source)) return false
    const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
    const names = (node) =>
      (ts.isIdentifier(node) && ['Spinner', 'ActivityIndicator'].includes(node.text)) ||
      ts.forEachChild(node, names) === true
    return names(tree)
  })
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
  'components/screens/onboarding/SavePlanParts.tsx':
    'SheetField is drawn only by SavePlanSheet, inside a SystemSheet',
  'components/screens/training/WorkoutTimeClock.tsx':
    'WorkoutScreen puts the clock in its KeyboardAvoidingView, through a render prop',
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
