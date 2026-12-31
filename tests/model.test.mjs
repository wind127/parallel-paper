import assert from 'node:assert/strict'
import test from 'node:test'
import {
  exampleDocument, getParagraph, importProse, markdown, markEdited, paragraph,
  parseBackup, readBackupFile, readManuscriptText, replaceParagraph, serializeBackup, withSnapshot,
} from '../src/model.ts'

test('strict UTF-8 imports preserve BOM-prefixed drafts and reject damaged strings', async () => {
  const doc = exampleDocument()
  const raw = serializeBackup(doc)
  const valid = new Blob(['\uFEFF', raw])
  assert.deepEqual(readBackupFile(await readManuscriptText(valid)).doc, doc)
  assert.equal(await readManuscriptText(new Blob(['文稿🌲\n\uFFFD'])), '文稿🌲\n\uFFFD')
  const invalid = Uint8Array.of(0xc3, 0x28)
  await assert.rejects(readManuscriptText(new Blob([invalid])), /UTF-8/)
  const damaged = new Blob(['{"title":"', invalid, '"}'])
  assert.equal(JSON.parse(await damaged.text()).title, '\uFFFD(')
  await assert.rejects(readManuscriptText(damaged), /UTF-8/)
})

test('private backups round-trip drafts across sections separately from the manuscript', () => {
  const original = exampleDocument()
  const first = original.sections[0].paragraphs[0].id
  const last = original.sections.at(-1).paragraphs[0].id
  const doc = replaceParagraph(original, first, before => ({ ...withSnapshot(before, 'edit'), en: 'Changed', dirty: 'both' }))
  const notes = new Map([[first, '批注甲\n原样保留空格  '], [last, '批注乙']])
  const raw = serializeBackup(doc, notes)
  assert.deepEqual(readBackupFile(raw), { doc, notes })
  assert.throws(() => parseBackup(raw), /备份/)
  const plain = serializeBackup(readBackupFile(raw).doc)
  assert.deepEqual(readBackupFile(plain), { doc, notes: new Map() })
  assert.deepEqual(parseBackup(plain), doc)
  assert.doesNotMatch(plain, /批注[甲乙]/)
  for (const language of ['zh', 'en', 'both']) assert.doesNotMatch(markdown(doc, language), /批注[甲乙]/)
})

test('invalid note values, non-paragraph targets and malformed documents are rejected together', () => {
  const manuscript = exampleDocument()
  const id = manuscript.sections[0].paragraphs[0].id
  for (const notes of [null, [], { abstract: 'wrong' }, { missing: 'wrong' }, { [id]: false }, { [id]: '' }]) {
    assert.throws(() => readBackupFile(JSON.stringify({ version: 2, manuscript, notes })), /批注/)
  }
  assert.throws(() => readBackupFile(JSON.stringify({ version: 2, manuscript: {}, notes: {} })), /备份/)
  assert.throws(() => readBackupFile('{'), /JSON/)
})

test('a second independently edited language requires an explicit direction', () => {
  for (const source of ['en', 'zh']) {
    const target = source === 'zh' ? 'en' : 'zh'
    assert.equal(markEdited(null, source), source)
    assert.equal(markEdited(source, source), source)
    assert.equal(markEdited(source, target), 'both')
    assert.equal(markEdited('both', target), 'both')
  }
})

test('captured history preserves both columns and the pending direction', () => {
  let p = { ...paragraph('First version.', '第一版。'), dirty: 'zh' }
  const initial = withSnapshot(p, 'before edit')
  assert.deepEqual(initial.history[0], {
    id: initial.history[0].id, at: initial.history[0].at,
    label: 'before edit', en: p.en, zh: p.zh, dirty: 'zh',
  })
  assert.equal(withSnapshot(initial, 'same state'), initial)
  p = initial
  for (let i = 0; i < 40; i++) p = withSnapshot({ ...p, en: String(i) }, 'edit')
  assert.equal(p.history.length, 30)
  assert.equal(p.history[0].en, '39')
})

test('a change in one paragraph leaves independent in-flight paragraph snapshots valid', () => {
  const doc = exampleDocument()
  const [first, second] = doc.sections[1].paragraphs
  const next = replaceParagraph(doc, first.id, p => ({ ...p, zh: 'edited', dirty: 'zh' }))
  assert.equal(getParagraph(next, second.id), second)
  assert.notEqual(getParagraph(next, first.id), first)
  assert.equal(next.sections[0], doc.sections[0])
})

test('JSON round-trip preserves bilingual text, edits, and history', () => {
  const doc = exampleDocument()
  const p = doc.sections[1].paragraphs[0]
  const draft = replaceParagraph(doc, p.id, before => ({ ...withSnapshot(before, 'edit'), en: 'Draft', dirty: 'en' }))
  assert.deepEqual(parseBackup(JSON.stringify(draft)), draft)
  assert.match(markdown(draft, 'en'), /## Introduction\n\nDraft/)
  assert.doesNotMatch(markdown(draft, 'zh'), /\bDraft\b/)
  assert.match(markdown(draft, 'both'), /## Introduction \/ 引言\n\nDraft/)
})

test('import rejects duplicate ids, unsupported schema, malformed history and impossible dates', () => {
  const cases = [
    doc => { doc.version = 2 },
    doc => { doc.sections = [] },
    doc => { doc.sections[0].id = '__proto__' },
    doc => { doc.sections[0].paragraphs[0].id = doc.sections[1].paragraphs[0].id },
    doc => { doc.sections[0].paragraphs[0].history = [{}] },
    doc => { doc.updatedAt = 1e30 },
  ]
  for (const mutate of cases) {
    const doc = exampleDocument()
    mutate(doc)
    assert.throws(() => parseBackup(JSON.stringify(doc)), /备份/)
  }
})

test('imports academic Markdown as a paper with aligned sections and untranslated source paragraphs', () => {
  const raw = '\uFEFF# Heat exposure\r\n\r\n## Abstract\r\n\r\nFirst line [1].\r\nContinuation.\r\n\r\nNext paragraph.\r\n\r\n### 2.1 Materials and Methods\r\n\nDetails.\n## Supplement ##'
  const doc = importProse(raw, 'en', 'draft.md')
  assert.equal(doc.title, 'Heat exposure')
  assert.deepEqual(doc.sections.map(s => [s.titleEn, s.titleZh]), [
    ['Abstract', '摘要'], ['2.1 Materials and Methods', '材料与方法'], ['Supplement', ''],
  ])
  assert.deepEqual(doc.sections[0].paragraphs.map(p => p.en), ['First line [1].\nContinuation.', 'Next paragraph.'])
  for (const p of doc.sections.flatMap(s => s.paragraphs)) {
    assert.equal(p.dirty, 'en')
    assert.equal(p.zh, '')
    assert.deepEqual(p.history, [])
  }
  assert.deepEqual(parseBackup(JSON.stringify(doc)), doc)
})

test('imports Chinese plain text verbatim, including number signs and indentation', () => {
  const doc = importProse('  第一段保留缩进。\n# 此处也是正文\n\n第二段 [3]。', 'zh', '初稿.v2.TXT')
  assert.equal(doc.title, '初稿.v2')
  assert.equal(doc.sections.length, 1)
  assert.deepEqual(doc.sections[0].paragraphs.map(p => [p.en, p.zh, p.dirty]), [
    ['', '  第一段保留缩进。\n# 此处也是正文', 'zh'], ['', '第二段 [3]。', 'zh'],
  ])
})

test('preserves a title-only document, empty outline sections, and fenced text containing heading markers', () => {
  const titleOnly = importProse('# 一篇论文', 'zh', '稿件.md')
  assert.equal(titleOnly.title, '一篇论文')
  assert.deepEqual(parseBackup(JSON.stringify(titleOnly)), titleOnly)
  const doc = importProse('## 引言\n## 局地温度\n~~~\n# literal\n\nx\n~~~', 'zh', '草稿.md')
  assert.deepEqual(doc.sections.map(s => [s.titleEn, s.titleZh]), [['Introduction', '引言'], ['', '局地温度']])
  assert.deepEqual(doc.sections[0].paragraphs, [])
  assert.equal(doc.sections[1].paragraphs[0].zh, '~~~\n# literal\n\nx\n~~~')
  assert.throws(() => importProse(' \r\n  ', 'en', 'draft.txt'), /没有正文/)
})
