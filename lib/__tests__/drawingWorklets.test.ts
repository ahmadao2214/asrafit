import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'

/**
 * The loading animation is recorded on the UI thread. A function called there
 * without the 'worklet' marker crashes the app, and only on a phone: the
 * browser has one thread, so nothing else notices.
 */
const FILES = [
  'components/loading/LanesMark.tsx',
  'components/boardInk/skiaInk.ts',
  'lib/loadingLanes.ts',
  'lib/boardInk/geometry.ts',
  'lib/boardInk/pen.ts',
]

function declaredFunctions(): Map<string, ts.FunctionDeclaration> {
  const found = new Map<string, ts.FunctionDeclaration>()
  for (const file of FILES) {
    const text = readFileSync(join(__dirname, '../..', file), 'utf8')
    const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true)
    source.forEachChild((node) => {
      if (ts.isFunctionDeclaration(node) && node.name) found.set(node.name.text, node)
    })
  }
  return found
}

function isWorklet(fn: ts.FunctionDeclaration): boolean {
  const first = fn.body?.statements[0]
  return (
    first !== undefined &&
    ts.isExpressionStatement(first) &&
    ts.isStringLiteral(first.expression) &&
    first.expression.text === 'worklet'
  )
}

function calledBy(fn: ts.FunctionDeclaration): string[] {
  const names: string[] = []
  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      names.push(node.expression.text)
    }
    node.forEachChild(visit)
  }
  fn.body?.forEachChild(visit)
  return names
}

describe('functions that draw on the UI thread', () => {
  const functions = declaredFunctions()

  it('only call functions that can run there too', () => {
    const missing = [...functions].flatMap(([name, fn]) =>
      isWorklet(fn)
        ? calledBy(fn)
            .filter((called) => functions.has(called) && !isWorklet(functions.get(called)!))
            .map((called) => `${name} calls ${called}`)
        : []
    )
    expect(missing).toEqual([])
  })

  it('include the ones the loading animation starts from', () => {
    const starts = ['drawMark', 'drawLines', 'inkInChalk', 'strokeWithNib', 'laneSpan', 'rgba']
    expect(starts.filter((name) => !isWorklet(functions.get(name)!))).toEqual([])
  })
})
