import test from 'node:test'
import assert from 'node:assert/strict'
import { checkTerms, compareDocuments, changedSpan } from '../src/checks.ts'
import { exampleDocument, serializeBackup, readBackupFile } from '../src/model.ts'

test('terms use whole words, aliases and both directions', () => {
  const doc = exampleDocument()
  doc.sections = [{id:'s', titleZh:'测试', paragraphs:[
    {id:'a',en:'Rain and training',zh:'下雨'},
    {id:'b',en:'AI improves the TREE  CANOPY.',zh:'改进了林冠。'},
    {id:'c',en:'No match',zh:'人工智能'},
    {id:'d',en:'C++',zh:'C++ 语言'},
  ]}]
  const result = checkTerms(doc,'AI = 人工智能\nTree canopy = 树冠 | 林冠\nC++ = C++ 语言\nai=人工智能')
  assert.equal(result.terms,3)
  assert.equal(result.hits,4)
  assert.deepEqual(result.issues.map(row=>row.target.paragraphId),['b','c'])
  assert.match(result.issues[0].missing,/中文/)
  assert.match(result.issues[1].missing,/英文/)
})

test('moving a paragraph past its neighbours reports only the moved text', () => {
  const before = exampleDocument()
  const section = before.sections[0]
  section.paragraphs = ['a', 'b', 'c', 'd'].map(id => ({id, zh:id, en:id}))
  const after = structuredClone(before)
  const rows = after.sections[0].paragraphs
  const moved = rows.shift()
  moved.zh = '修改'
  rows.push(moved)
  const result = compareDocuments(before, after)
  assert.deepEqual(result.changes.map(row => [row.target.paragraphId, row.kind]), [['a','移动并修改']])
  const next = structuredClone(after)
  next.sections[1].paragraphs.unshift(next.sections[0].paragraphs.pop())
  assert.deepEqual(compareDocuments(after,next).changes.map(row => row.kind), ['移动'])
})

test('term matching respects both Unicode boundaries at different offsets', () => {
  const doc = exampleDocument()
  const row = { id: 'p', en: '', zh: '待译' }
  doc.sections = [{ id: 's', titleZh: '边界', paragraphs: [row] }]
  for (const [characters, expected] of [['𠀀é表9_\u0338', 0], ['🌲（）。/', 1]]) {
    for (const ch of characters) {
      for (const value of [ch + 'AI', 'AI' + ch]) {
        row.en = 'x ' + value + ' y'
        assert.equal(checkTerms(doc, 'AI = 人工智能').issues.length, expected, row.en)
      }
    }
  }
})

test('bad glossary lines and contradictory mappings identify their position', () => {
  for (const value of ['A = B\nwrong', 'A = B\na = C','A = B\nB = |']) {
    assert.throws(()=>checkTerms(exampleDocument(),value), /第 2 行/)
  }
})

test('compare stable paragraph ids across imports without exposing notes or marking index shifts', () => {
  const original = exampleDocument()
  const section = original.sections[1]
  const first = section.paragraphs[0]
  const baseline = readBackupFile(serializeBackup(original, new Map([[first.id,'private draft']]))).doc
  const current = structuredClone(original)
  current.id = 'reimported'
  const changed = current.sections[1].paragraphs
  changed[0].zh += '新句。'
  changed.unshift({...first,id:'new'})
  changed.pop()
  const result=compareDocuments(baseline,current)
  assert.deepEqual(result.changes.map(change=>change.kind),['新增','修改','删除'])
  assert.equal(result.changes[1].target.paragraphId,first.id)
  assert.ok(!JSON.stringify(result).includes('private draft'))
  assert.deepEqual(compareDocuments(baseline,original).changes,[])
})

test('order changes are separate from text and Unicode highlights keep whole code points',()=>{
  const before=exampleDocument()
  const current=structuredClone(before)
  current.sections[1].paragraphs.reverse()
  assert.ok(compareDocuments(before,current).changes.some(change=>change.kind==='移动'))
  assert.deepEqual(changedSpan('甲🌳乙','甲🌴乙'),{prefix:'甲',before:'🌳',after:'🌴',suffix:'乙'})
  assert.deepEqual(changedSpan('test','test ok'),{prefix:'test',before:'',after:' ok',suffix:''})
})

test('invisible breaks copied from a PDF do not hide glossary mismatches', () => {
  const doc = exampleDocument()
  doc.sections = [{id:'s', titleZh:'检查', paragraphs:[
    {id:'a',en:'A micro\u00adscope',zh:'待译'},
    {id:'b',en:'A micro\u200bscope',zh:'显\ufeff微镜'},
    {id:'c',en:'microscope',zh:'显\u200b微镜'},
  ]}]
  const result = checkTerms(doc, 'microscope = 显微镜')
  assert.equal(result.hits, 3)
  assert.deepEqual(result.issues.map(row => row.target.paragraphId), ['a'])
  assert.equal(doc.sections[0].paragraphs[0].en, 'A micro\u00adscope')
})
