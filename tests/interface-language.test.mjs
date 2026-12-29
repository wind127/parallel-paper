import assert from 'node:assert/strict'
import test from 'node:test'
import { checkAlignment, checkTerms, compareDocuments } from '../src/checks.ts'

const english = (_zh, en) => en
const example = {
  title: 'Draft',
  sections: [{
    id: 's1', titleEn: 'Results', titleZh: '实测结果',
    paragraphs: [{ id: 'p1', en: 'Figure 3 shows 24% coverage.', zh: '图 2 显示覆盖率为 42%。' }],
  }],
}

test('English checks preserve manuscript text, targets and the default Chinese report', () => {
  const original = structuredClone(example)
  const zh = checkAlignment(example)
  const en = checkAlignment(example, english)
  assert.deepEqual(en.map(r => r.target), zh.map(r => r.target))
  assert.match(zh[0].label, /第 1 段/)
  assert.match(en[0].label, /实测结果 · Paragraph 1/)
  assert.ok(en.some(r => r.detail.includes('Figure 3') && r.detail.includes('Figure 2')))
  assert.ok(en.some(r => r.detail.includes('24') && r.detail.includes('42')))
  assert.deepEqual(example, original)
})

test('English glossary errors and version labels leave user titles intact', () => {
  assert.throws(() => checkTerms(example, 'incomplete', english), /Line 1/)
  const previous = { ...example, title: '旧稿' }
  const changes = compareDocuments(previous, example, english).changes
  assert.equal(changes[0].label, 'Manuscript title')
  assert.equal(changes[0].before.zh, '旧稿')
  assert.equal(changes[0].after.zh, 'Draft')
})
