import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'

const day = 86400000
const start = Date.UTC(2026, 0, 1)
const week = 7 * day
const clock = class extends Date { static now() { return start + week } }
const browser = vm.createContext({window:{}, Date:clock,
  escapeText:s => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;')})
for (const file of ['course.js','practical.js','field-review.js']) {
  vm.runInContext(readFileSync(new URL(file, import.meta.url), 'utf8'), browser, {filename:file})
}
const {Course, FieldTasks, Followup} = browser.window
const bank = [...Course, ...FieldTasks].flatMap(p => p.units.flatMap((u,n) =>
  u.questions.map((q,i) => ({...q, key:p.id + '/' + n + '/' + i, unit:p.id + '/' + n,
    chapter:p.id, section:u.title}))))
const due = (events, now = start + week) => Array.from(Followup.due({events}, bank, now), q => q.key)
const report = events => Followup.view({events}, bank)
function attempt(q, at = start, extra = {}) {
  return {key:q.key, unit:q.unit, skill:q.skill, startedAt:at, at, verified:true,
    verdict:'correct', choice:!!q.choices, ...extra}
}
function record(events, q, at, extra) {
  const item = attempt(q, at, extra)
  Followup.collect({events}, item, q, bank)
  events.push(item)
  return item
}

// Every held-out item, including those absent from all ordinary review histories.
const variants = bank.filter(Followup.reserved)
assert.equal(variants.length, 69)
assert.deepEqual(due([]), [])
assert(!report([]).includes('data-path="followup"'))
const firstPass = []
for (const variant of variants) {
  const initial = bank.find(q => q.unit === variant.unit && q.objective === variant.objective &&
    /^Transfer/.test(q.prompt))
  assert(initial && initial.key !== variant.key && initial.prompt !== variant.prompt)
  const e = record(firstPass, initial, start, {due:start + day, plays:1, source:'recording'})
  assert.equal(e.transfer, true)
}
assert.deepEqual(due(firstPass, start + week - 1), [])
assert.deepEqual(due(firstPass), variants.map(q => q.key))
const html = report(firstPass)
assert.match(html, /data-path="followup"/)
for (const pack of [...Course, ...FieldTasks]) assert(html.includes(pack.title))
for (const q of variants) assert(!html.includes(q.prompt))
const queue = Followup.due({events:firstPass}, bank, start + week)
for (const q of queue) {
  const item = record(firstPass, q, start + week, {plays:1, source:'recording'})
  assert.equal(item.followup, true)
  assert.equal(item.transfer, false)
}
assert.deepEqual(due(firstPass, start + 30 * day), [])
assert.doesNotMatch(report(firstPass), /First attempts excluded/)
assert.match(report(firstPass), /Listening · 1 \/ 1/)

// No prior event or due date on the new question. Wait for the last contact,
// even across a settings change, a repeated review or a handoff in reverse order.
const section = bank.filter(q => q.unit === 'lesson-1/0')
const [lesson] = section
const variant = section.find(Followup.reserved)
const initial = attempt(lesson)
const later = attempt(lesson, start + day, {assisted:true})
assert.deepEqual(due([initial]), [variant.key])
assert.deepEqual(due([later, initial]), [])
assert.deepEqual(due([later, initial], start + 8 * day), [variant.key])
assert.deepEqual(due([later]), [])
const early = attempt(variant, start + week, {startedAt:start + week - 1, delayed:true})
assert.deepEqual(due([early, initial], start + 20 * day), [])
assert.match(report([early, initial]), /First attempts excluded.*1/)
assert.deepEqual(due([attempt(variant), initial]), [])
assert.deepEqual(due([attempt(lesson, start, {delayed:true, due:start + day})], start + day), [])

// Same unit, separate objectives. A wrong first answer is evidence and a
// successful retry cannot replace it. Other objectives can mature independently.
const field = bank.filter(q => q.chapter === 'field-1')
const [pick, fill, hear, nextPick, nextFill, nextHear] = field
const history = []
record(history, pick, start, {verdict:'incorrect'})
record(history, fill, start + day)
assert.deepEqual(due(history), [nextPick.key])
assert.deepEqual(due(history, start + 8 * day), [nextPick.key, nextFill.key])
assert.equal(record(history, nextPick, start + week, {verdict:'incorrect'}).followup, true)
assert.equal(record(history, nextPick, start + week + 1).followup, false)
assert.equal(record(history, pick, start + week + 2).transfer, false)
assert.match(report(history), /First transfer<b>1 \/ 2<\/b>/)
assert.match(report(history), /Choice · 0 \/ 1/)
assert.deepEqual(due(history, start + 30 * day), [nextFill.key])

for (const flags of [{assisted:true}, {selfChecked:true}, {hinted:true}, {verified:false,verdict:'skipped'},
  {verified:false,verdict:'unverified'}, {key:fill.key + '/recognition'}, {skill:'reading'}, {choice:true}]) {
  assert.deepEqual(due([attempt(fill, start, flags)]), [])
  const events = [attempt(fill)]
  const exposure = record(events, nextFill, start + week, {...flags, key:flags.key ? nextFill.key + '/recognition' : nextFill.key})
  assert.equal(exposure.followup, false)
  assert.deepEqual(due(events, start + 14 * day), [])
}
const heard = attempt(hear, start, {plays:1, source:'recording'})
assert.deepEqual(due([heard]), [nextHear.key])
assert.deepEqual(due([{...heard, plays:0}]), [])
assert.deepEqual(due([{...heard, source:'transcript', key:hear.key + '/reading'}]), [])
const audioHistory = [heard]
const checked = record(audioHistory, nextHear, start + week, {plays:1, source:'recording'})
assert(checked.followup)
checked.verified = false
checked.verdict = 'unverified'
assert.match(report(audioHistory), /First attempts excluded.*1/)
assert.deepEqual(due(audioHistory), [])

const afterPush = [attempt(lesson), attempt(variant, start + week)]
Followup.collect({events:afterPush}, afterPush[1], variant, bank)
assert.equal(afterPush[1].followup, true)
assert.equal(afterPush[1].delayed, true)
assert.deepEqual(due(afterPush), [])
const preview = report([attempt(lesson, start + day)])
assert.match(preview, /Next check opens/)
assert(!preview.includes(variant.prompt))
assert(!preview.includes(variant.feedback))
assert(!preview.includes(variant.answers[0]))
console.log('Follow-up checks passed for all 69 fresh variants, timing, evidence and chapter reports.')
