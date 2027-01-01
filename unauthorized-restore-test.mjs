// A checksum protects against damage. Independently validate the imported fields.
import assert from 'node:assert/strict'
import test from 'node:test'
import {readFileSync} from 'node:fs'
import {createHash, webcrypto} from 'node:crypto'
import vm from 'node:vm'

const read = name => readFileSync(new URL(name, import.meta.url), 'utf8')
const window = {crypto: webcrypto}
const script = read('./recovery.js').replace('Object.freeze({open,', 'Object.freeze({open, parse,')
vm.runInNewContext(script, {window, TextEncoder, structuredClone})
vm.runInNewContext(read('./research.js'), {window})
const step = {mode: 'kana', count: 1, cue: 'text'}
const word = ['あ', 'synthetic']
const settings = {threshold: 90, interval: 7, maxDays: 60, retries: 1}
const local = {
  revision: 1, method: 'Adaptive', selected: 0, count: 1, run: null,
  lists: [{name: 'A & B', words: [word]}], plans: {}, sessions: [], previews: [],
  prefs: {first: [step], fix: [step], goal: 10, budget: 15, auto: false, guided: true, speak: false, boundary: true},
  course: {events: [], completed: [], ratings: {}, overrides: [], settings}
}

function fixture(edit) {
  const body = {format: 'jla-study', version: 1, createdAt: 1700000000000, local: structuredClone(local), practice: []}
  edit(body.local)
  body.sha256 = createHash('sha256').update(JSON.stringify(body)).digest('hex')
  return JSON.stringify(body)
}

test('older optional settings and real playback states remain readable', async () => {
  const parse = window.Recovery.parse
  assert.equal((await parse(fixture(() => {}))).local.lists[0].name, 'A & B')
  const file = fixture(profile => {
    profile.playbackLog = ['requested','started','failed','interrupted','completed'].map(status =>
      ({status, requestedAt: 1700000000000, word: JSON.stringify(word), lang: 'ja', automatic: true, source: 'recording'}))
    profile.research = {enabled: false, actions: [], trials: [], courseIndex: 100}
    profile.prefs.strictLegacy = true
    profile.course.settings.mix = false
  })
  assert.deepEqual(JSON.parse(JSON.stringify((await parse(file)).local)), JSON.parse(file).local)
})

test('rechecksummed optional fields cannot interrupt save or supply markup as controls', async () => {
  for (const edit of [
    profile => profile.research = {enabled: true, actions: {}},
    profile => profile.research = {courseIndex: -1, enabled: true},
    profile => profile.research = {trials: [{items: null}]},
    profile => profile.playbackLog = [null],
    profile => profile.playbackLog = [{status: '<b>started</b>'}],
    profile => profile.prefs.strictLegacy = 'false',
    profile => profile.course.settings.typing = [],
    profile => profile.course.settings.source = '<b>unknown</b>',
    profile => profile.course.settings.policy = 'unknown',
    profile => profile.course.ratings = JSON.parse('{"constructor":{"prototype":{}}}'),
    profile => profile.plans['<b>malformed</b>'] = [word]
  ]) {
    await assert.rejects(window.Recovery.parse(fixture(edit)), /invalid/, edit.toString())
  }
})

test('research annotations must be appendable before accepting the profile', async () => {
  const pending = [{at: 1700000000000, word, kind: 'initial'}]
  const malformed = fixture(profile => profile.research = {enabled: true, actions: {}})
  assert.throws(() => window.Research.capture(JSON.parse(malformed).local, [], pending), /push/)
  await assert.rejects(window.Recovery.parse(malformed), /invalid/)
  const good = fixture(profile => profile.research = {enabled: true, actions: [], trials: []})
  const profile = (await window.Recovery.parse(good)).local
  window.Research.capture(profile, [], pending)
  assert.equal(profile.research.actions.length, 1)
})
