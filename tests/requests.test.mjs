import assert from 'node:assert/strict'
import test from 'node:test'
import { ParagraphRequests } from '../src/requests.ts'

test('turning off auto-sync stops all automatic edits and preserves explicit requests', () => {
  const requests = new ParagraphRequests()
  const first = requests.start('first', true)
  const manual = requests.start('manual', false)
  const second = requests.start('second', true)
  assert.deepEqual(requests.cancelAutomatic(), ['first', 'second'])
  assert.equal(first.aborted, true)
  assert.equal(second.aborted, true)
  assert.equal(manual.aborted, false)
  assert.deepEqual(requests.cancelAutomatic(), [])
  requests.cancelAll()
  assert.equal(manual.aborted, true)
})

test('a late response cannot cancel a replacement request on the same paragraph', () => {
  const requests = new ParagraphRequests()
  const stale = requests.start('p', true)
  const current = requests.start('p', false)
  assert.equal(stale.aborted, true)
  requests.finish('p', stale)
  assert.deepEqual(requests.cancelAutomatic(), [])
  assert.equal(current.aborted, false)
  requests.cancel('p')
  assert.equal(current.aborted, true)
})

test('completed requests leave no busy state for the next automatic cancellation', () => {
  const requests = new ParagraphRequests()
  const done = requests.start('p', true)
  requests.finish('p', done)
  assert.deepEqual(requests.cancelAutomatic(), [])
  assert.equal(done.aborted, false)
})
