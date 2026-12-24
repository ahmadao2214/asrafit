import { existsSync, readdirSync, readFileSync, statSync } from 'fs'
import { dirname, join, relative } from 'path'
import ts from 'typescript'

// Issue #181: on web, a focusable control must activate from the keyboard.
// React Native Web's Pressable presses on Enter for any role, but on Space
// only for buttons, and a Tamagui element with onPress gets no key handling
// at all. So:
//  1. A Pressable with a switch, checkbox, radio or tab role handles its own
//     keys (spaceActivates, or an onKeyDown of its own).
//     First Run radios also move with the arrow keys, as one tab stop.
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
// React Native's own, and the app's wrappers that pass their props to it.
const PRESSABLE = /Pressable$/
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

/** Every variable and function a file declares, by name. */
function declarations(file: ts.SourceFile): Map<string, string> {
  const declared = new Map<string, string>()
  const visit = (node: ts.Node) => {
    if (ts.isVariableDeclaration(node) || ts.isFunctionDeclaration(node)) {
      if (node.name && ts.isIdentifier(node.name)) {
        declared.set(node.name.text, node.getText(file))
      } else if (node.name && ts.isObjectBindingPattern(node.name)) {
        // const { webProps } = useRadioNavigation(...)
        for (const { name } of node.name.elements) {
          if (ts.isIdentifier(name)) declared.set(name.text, node.getText(file))
        }
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(file)
  return declared
}

/** Each hook a file imports from the app, by name, with its source. */
function importedHooks(path: string, file: ts.SourceFile): Map<string, string> {
  const hooks = new Map<string, string>()
  for (const statement of file.statements) {
    if (!ts.isImportDeclaration(statement)) continue
    const from = (statement.moduleSpecifier as ts.StringLiteral).text
    const bindings = statement.importClause?.namedBindings
    if (!from.startsWith('.') || !bindings || !ts.isNamedImports(bindings)) continue
    const target = ['.ts', '.tsx'].map((ext) => join(dirname(path), from + ext)).find(existsSync)
    if (!target) continue
    for (const { name } of bindings.elements) {
      if (!/^use[A-Z]/.test(name.text)) continue
      const source = ts.createSourceFile(
        target,
        readFileSync(target, 'utf8'),
        ts.ScriptTarget.Latest,
        true
      )
      const body = declarations(source).get(name.text)
      if (body) hooks.set(name.text, body)
    }
  }
  return hooks
}

/**
 * Whether an element's onKeyDown or spreads handle `key`. Follows the names
 * they use to their declarations in the same file or to a hook it imports, so
 * a handler that only knows Escape doesn't count as Space handling.
 */
function handlesKey(code: string[], key: RegExp, declared: Map<string, string>): boolean {
  const all = followed(code, declared)
  if (/\bspaceActivates\(/.test(all)) return true
  return /\bonKeyDown\b/.test(all) && key.test(all)
}

/** The code, and everything it names, as far as `declared` goes. */
function followed(code: string[], declared: Map<string, string>): string {
  const seen = new Set<string>()
  const queue = [...code]
  let all = ''
  while (queue.length > 0) {
    const part = queue.pop() as string
    all += part
    for (const name of part.match(/[A-Za-z_$][\w$]*/g) ?? []) {
      const body = declared.get(name)
      if (body === undefined || seen.has(name)) continue
      seen.add(name)
      queue.push(body)
    }
  }
  return all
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
  /** Radios the arrow keys don't move between, so each is a tab stop of its own. */
  arrowlessRadios: Finding[]
  /** Pressables with a Space role that do handle keys: proof the scan sees them. */
  guarded: number
}

function scan(path: string, text = readFileSync(path, 'utf8')): ScanResult {
  const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const tamagui = tamaguiImports(file)
  const spaceRolePressables: Finding[] = []
  const tamaguiPressables: Finding[] = []
  const arrowlessRadios: Finding[] = []
  let guarded = 0

  const declared = new Map([...importedHooks(path, file), ...declarations(file)])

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
      const keyCode: string[] = []
      for (const attr of attrs) {
        if (ts.isJsxSpreadAttribute(attr) || attr.name.getText(file) === 'onKeyDown') {
          keyCode.push(attr.getText(file))
        }
      }
      const line = file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1
      const finding = { file: relative(ROOT, path), line, tag, roles }

      if (PRESSABLE.test(tag) && roles.some((r) => SPACE_ROLES.has(r))) {
        if (handlesKey(keyCode, /' '/, declared)) guarded++
        else spaceRolePressables.push(finding)
      }
      if (
        PRESSABLE.test(tag) &&
        roles.includes('radio') &&
        !/\bArrow(Down|Right)\b/.test(followed(keyCode, declared))
      ) {
        arrowlessRadios.push(finding)
      }
      if (
        tamagui.has(tag) &&
        tag !== 'Button' && // Tamagui's Button renders a native <button>
        named('onPress') &&
        roles.some((r) => INTERACTIVE_ROLES.has(r)) &&
        !handlesKey(keyCode, /' '|'Enter'/, declared)
      ) {
        tamaguiPressables.push(finding)
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(file)
  return { spaceRolePressables, tamaguiPressables, arrowlessRadios, guarded }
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
      const escapeOnly = { onKeyDown: (k) => k.key === 'Escape' && close() }
      const g = <Pressable role="checkbox" onPress={f} {...escapeOnly} />
      const { colors } = useSystemRoles(f)
      const h = <Pressable role="radio" onPress={f} {...colors} />
      const i = <ChoicePressable role="radio" onPress={f} />
      const j = <ChoicePressable role="radio" onPress={f} {...spaceActivates(f)} />
    `)
    expect(broken.spaceRolePressables.map((x) => x.line)).toEqual([4, 5, 6, 10, 12, 13])
    expect(broken.arrowlessRadios.map((x) => x.line)).toEqual([5, 12, 13, 14])
    expect(broken.tamaguiPressables.map((x) => x.line)).toEqual([7, 8])

    const fixed = fixture(`
      import { useRadioNavigation } from './components/system/useRadioNavigation'
      const onSpace = (k) => { if (k.key === ' ') f() }
      const webProps = { onKeyDown: onSpace }
      function enterActivates(f) { return { onKeyDown: (k) => k.key === 'Enter' && f() } }
      const a = <Pressable accessibilityRole="checkbox" onPress={f} {...spaceActivates(f)} />
      const b = <Pressable role="radio" onPress={f} {...webProps} />
      const c = <Pressable role="tab" onPress={f} onKeyDown={onSpace} />
      const d = <Pressable accessibilityRole="button" onPress={f} />
      const e = <Text accessibilityRole="link" onPress={f} {...enterActivates(f)}>Terms</Text>
      const g = <Button onPress={f}>Retry</Button>
      const h = <Text onPress={f}>Tap the label too</Text>
      const { rowRef, webProps: radioProps } = useRadioNavigation(on, f)
      const i = <Pressable role="radio" onPress={f} {...radioProps} />
      const j = <ChoicePressable role="radio" onPress={f} {...radioProps} />
    `)
    expect(fixed.spaceRolePressables).toEqual([])
    expect(fixed.tamaguiPressables).toEqual([])
    expect(fixed.guarded).toBe(5)
    // Only the bare handler, which knows Space alone.
    expect(fixed.arrowlessRadios.map((x) => x.line)).toEqual([9])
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

  it('every First Run radio moves with the arrow keys', () => {
    const inFirstRun = ({ file }: Finding) => file.startsWith('components/screens/onboarding/')
    expect(results.flatMap((r) => r.arrowlessRadios).filter(inFirstRun)).toEqual([])
  })

  it('no Tamagui element with onPress and an interactive role lacks key handling', () => {
    expect(results.flatMap((r) => r.tamaguiPressables)).toEqual([])
  })
})
