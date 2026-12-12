// Offline synthetic decisions. A thrown exception never counts as a correct rejection.
import { checkTerms } from '../src/checks.ts'

const fixtures = [
  ['punctuation', true, '(AI).', '待译'],
  ['full-width', true, 'ＡＩ', '旧译'],
  ['phrase', true, 'Tree   canopy', '树顶', 'tree canopy = 树冠 | 林冠'],
  ['symbol', true, 'code in C++.', '编程', 'C++ = C加加'],
  ['emoji-boundary', true, '📚AI📚', '待译'],
  ['word-internal', false, 'rain', '雨'],
  ['alias', false, 'tree canopy', '林冠', 'tree canopy = 树冠 | 林冠'],
  ['identifier', false, 'model_AI', '名称'],
  ['astral-letter', false, '𐐀AI', '名称'],
  ['combining-mark', false, 'AI\u0338', '名称'],
]

function probe(en, zh, glossary = 'AI = 人工智能') {
  const paragraphs = [{ id: 'a', en: '', zh: '' }, { id: 'b', en, zh }]
  const doc = { sections: [{ id: 's', titleZh: '示例', paragraphs }] }
  const { issues } = checkTerms(doc, glossary)
  if (issues.some(issue => issue.target.paragraphId !== 'b' || issue.target.sectionId !== 's')) {
    throw new Error('Wrong paragraph')
  }
  return issues.some(issue => issue.missing.includes('中文未找到'))
}

const cases = fixtures.map(([id, expected, ...args]) => {
  try {
    const actual = probe(...args)
    if (typeof actual !== 'boolean') throw new TypeError('Expected a binary decision')
    return { id, expected, actual }
  } catch (error) {
    return { id, expected, actual: null, error: error.name }
  }
})
const failures = cases.filter(row => row.expected !== row.actual).map(row => row.id)
console.log(JSON.stringify({ suite: 'parallel-paper', version: 1, cases, failures }, null, 2))
if (failures.length) process.exitCode = 1
