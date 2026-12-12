import test from 'node:test'
import assert from 'node:assert/strict'
import { checkAlignment } from '../src/checks.ts'

const risk = (...pairs) => checkAlignment({ sections: pairs.map(([en, zh], i) => ({
  id: 's' + i, titleEn: 'Part ' + i, paragraphs: [{ id: 'p' + i, en, zh }]
})) })

test('separate references, values and numeric citations without counting twice', () => {
  assert.deepEqual(risk(['Figure 3, 1,250.5% [12]', '图 ３，1250.5% [12]']), [])
  assert.deepEqual(risk(['Table 2, 10% [1]', '表 3，10% [5]']).map(x => x.kind), ['reference', 'citation'])
  assert.deepEqual(risk(['not 50%', '50'], ['yes', '']).map(x => x.kind), ['number','polarity','missing'])
})

test('jump to either side of an explicit definition conflict', () => {
  const [row] = risk(['Deep learning (DL)', '深度学习'], ['Data lake (DL)', '数据湖'])
  assert.equal(row.kind, 'definition')
  assert.equal(row.previous.paragraphId, 'p0')
  assert.equal(row.target.paragraphId, 'p1')
  assert.equal(risk(['Deep learning (DL)', '深度学习'], ['deep learning (DL)', '深度学习']).length, 0)
})
