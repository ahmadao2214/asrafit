import { readdirSync, readFileSync, statSync } from 'fs'
import { join, relative } from 'path'
import ts from 'typescript'

// Issue #181: on web, a focusable control must activate from the keyboard.
// React Native Web's Pressable presses on Enter for any role, but on Space
// only for buttons, and a Tamagui element with onPress gets no key handling
// at all. So:
//  1. A Pressable with a switch, checkbox, radio or tab role handles its own
//     keys (spaceActivates, or an onKeyDown of its own).
//  2. A Tamagui element with onPress and an interactive role handles its own
//     keys too, or is swapped for a Pressable.
// This scans the source because the failure only shows in a browser.

const ROOT = join(__dirname, '..', '..')
const SCANNED = ['app', 'components']
// Developer-only screens, not part of the athlete's app.
const SKIPPED = ['app/dev', '__tests__']
const SPACE_ROLES = new Set([
  'switch',
  'checkbox',
  'radio',
  'tab',
  'menuitemcheckbox',
  'menuitemradio',
])
const INTERACTIVE_ROLES = new Set(['button', 'link', ...SPACE_ROLES])

function sourceFiles(dir: string): string[] {
  const out: string[] = []
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    const rel = relative(ROOT, full)
    if (SKIPPED.some((skip) => rel === skip || rel.includes(`${skip}/`) || name === skip)) continue
    if (statSync(full).isDirectory()) out.push(...sourceFiles(full))
    else if (full.endsWith('.tsx')) out.push(full)
  }
  return out
}

/** Every string literal a role attribute can take, e.g. `isSwitch ? 'switch' : 'button'`. */
function roleValues(attr: ts.JsxAttribute): string[] {
  const init = attr.initializer
  if (!init) return []
  if (ts.isStringLiteral(init)) return [init.text]
  const values: string[] = []
  const visit = (node: ts.Node) => {
    if (ts.isStringLiteralLike(node)) values.push(node.text)
    ts.forEachChild(node, visit)
  }
  visit(init)
  return values
}

function tamaguiImports(file: ts.SourceFile): Set<string> {
  const names = new Set<string>()
  for (const statement of file.statements) {
    if (!ts.isImportDeclaration(statement)) continue
    const from = (statement.moduleSpecifier as ts.StringLiteral).text
    if (from !== 'tamagui' && !from.startsWith('@tamagui/')) continue
    const bindings = statement.importClause?.namedBindings
    if (bindings && ts.isNamedImports(bindings)) {
      for (const element of bindings.elements) names.add(element.name.text)
    }
  }
  return names
}

interface Finding {
  file: string
  line: number
  tag: string
  roles: string[]
}

interface ScanResult {
  spaceRolePressables: Finding[]
  tamaguiPressables: Finding[]
  /** Pressables with a Space role that do handle keys: proof the scan sees them. */
  guarded: number
}

function scan(path: string, text = readFileSync(path, 'utf8')): ScanResult {
  const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const tamagui = tamaguiImports(file)
  const spaceRolePressables: Finding[] = []
  const tamaguiPressables: Finding[] = []
  let guarded = 0

  // A spread handles keys when it calls spaceActivates, writes an onKeyDown
  // inline, or names a value whose declaration in this file has one.
  const spreadHandlesKeys = (spread: ts.JsxSpreadAttribute) => {
    const body = spread.expression.getText(file)
    if (/\bspaceActivates\(|\bonKeyDown\b/.test(body)) return true
    const ids: string[] = []
    const collect = (node: ts.Node) => {
      if (ts.isIdentifier(node)) ids.push(node.text)
      ts.forEachChild(node, collect)
    }
    collect(spread.expression)
    if (ts.isIdentifier(spread.expression)) ids.push(spread.expression.text)
    return ids.some((id) =>
      new RegExp(`\\b(const|let|function)\\s+${id}\\b[\\s\\S]{0,1500}?\\bonKeyDown\\b`).test(text)
    )
  }

  const visit = (node: ts.Node) => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName.getText(file)
      const attrs = node.attributes.properties
      const named = (name: string) =>
        attrs.find(
          (a): a is ts.JsxAttribute => ts.isJsxAttribute(a) && a.name.getText(file) === name
        )
      const roles = [named('role'), named('accessibilityRole')].flatMap((a) =>
        a ? roleValues(a) : []
      )
      const handlesKeys =
        Boolean(named('onKeyDown')) ||
        attrs.some((a) => ts.isJsxSpreadAttribute(a) && spreadHandlesKeys(a))
      const line = file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1
      const finding = { file: relative(ROOT, path), line, tag, roles }

      if (tag === 'Pressable' && roles.some((r) => SPACE_ROLES.has(r))) {
        if (handlesKeys) guarded++
        else spaceRolePressables.push(finding)
      }
      if (
        tamagui.has(tag) &&
        tag !== 'Button' && // Tamagui's Button renders a native <button>
        named('onPress') &&
        roles.some((r) => INTERACTIVE_ROLES.has(r)) &&
        !handlesKeys
      ) {
        tamaguiPressables.push(finding)
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(file)
  return { spaceRolePressables, tamaguiPressables, guarded }
}

const results = SCANNED.flatMap((dir) => sourceFiles(join(ROOT, dir))).map((path) => scan(path))

describe('web keyboard activation (#181)', () => {
  it('flags the patterns that break, and passes their fixes', () => {
    const fixture = (body: string) =>
      scan(
        join(ROOT, 'fixture.tsx'),
        `import { Pressable } from 'react-native'\nimport { XStack, Text, Button } from 'tamagui'\n${body}`
      )
    const broken = fixture(`
      const a = <Pressable accessibilityRole="checkbox" onPress={f} />
      const b = <Pressable role="radio" onPress={f} />
      const c = <Pressable accessibilityRole={on ? 'switch' : 'button'} onPress={f} />
      const d = <XStack role="button" onPress={f} />
      const e = <Text accessibilityRole="link" onPress={f}>Terms</Text>
    `)
    expect(broken.spaceRolePressables.map((x) => x.line)).toEqual([4, 5, 6])
    expect(broken.tamaguiPressables.map((x) => x.line)).toEqual([7, 8])

    const fixed = fixture(`
      const webProps = { onKeyDown: handler }
      function enterActivates(f) { return { onKeyDown: f } }
      const a = <Pressable accessibilityRole="checkbox" onPress={f} {...spaceActivates(f)} />
      const b = <Pressable role="radio" onPress={f} {...webProps} />
      const c = <Pressable role="tab" onPress={f} onKeyDown={g} />
      const d = <Pressable accessibilityRole="button" onPress={f} />
      const e = <Text accessibilityRole="link" onPress={f} {...enterActivates(f)}>Terms</Text>
      const g = <Button onPress={f}>Retry</Button>
      const h = <Text onPress={f}>Tap the label too</Text>
    `)
    expect(fixed.spaceRolePressables).toEqual([])
    expect(fixed.tamaguiPressables).toEqual([])
    expect(fixed.guarded).toBe(3)
  })

  it('scans the app, and sees the controls it guards', () => {
    const files = SCANNED.flatMap((dir) => sourceFiles(join(ROOT, dir)))
    expect(files.some((f) => f.endsWith('components/screens/record/RecordRow.tsx'))).toBe(true)
    expect(files.some((f) => f.includes('app/dev/'))).toBe(false)
    // Switch rows, checkboxes, radio groups and tabs across the app.
    expect(results.reduce((sum, r) => sum + r.guarded, 0)).toBeGreaterThanOrEqual(5)
  })

  it('every switch, checkbox, radio and tab Pressable activates on Space', () => {
    expect(results.flatMap((r) => r.spaceRolePressables)).toEqual([])
  })

  it('no Tamagui element with onPress and an interactive role lacks key handling', () => {
    expect(results.flatMap((r) => r.tamaguiPressables)).toEqual([])
  })
})
