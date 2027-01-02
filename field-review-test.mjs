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
{
  const held = variants.find(q => q.chapter === 'lesson-1')
  const base = bank.find(q=>q.unit === held.unit && q.skill==='practice' && !Followup.reserved(q))
  const alt = {...base, formId:'v1/'+base.key, prompt:'New situation'}
  const history=[]
  const real = {ms:1000,choice:true}
  const practice = record(history,base,start,real)
  const different = record(history,alt,start+day,{...real,formId:alt.formId})
  const repeated = record(history,alt,start+2*day,{...real,formId:alt.formId})
  assert.deepEqual([practice.transfer,different.transfer,repeated.transfer],[true,true,false])
  const after = record(history,held,start+2*day+week)
  assert.equal(after.followup,true)
  const view = report(history)
  assert.match(view,/7.0 days since last section practice/)
  assert.match(view,/3 prior attempts · 3 s recorded/)
  assert.match(view,/Retained on this check/)
  const unknown = report([...history.slice(0,-1),{...after,verified:false,verdict:'skipped'}])
  assert.match(unknown,/Retention unknown/)
  assert.doesNotMatch(unknown,/Retained on this check/)
}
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

// Exercise the real course controller. A shuffle that puts reserved items
// first exposes even one stray listening cue without repeated random trials.
const listeners = {}
const controller = vm.createContext({
  Date:clock, day, data:{}, ready:true, busy:false, screen:'course',
  app:{
    addEventListener:(type,fn)=>{ listeners[type]=fn },
    querySelectorAll:()=>['reading','listening','writing','grammar','practice'].map(value=>({value}))
  },
  document:{getElementById:id=>id==='level'?{value:'unknown'}:null},
  save:async()=>{}, render:()=>{}, marker:String, escapeText:String, option:()=>'',
  shuffled:values=>[...values].sort((a,b)=>Number(Followup.reserved(b))-Number(Followup.reserved(a)))
})
controller.window = controller
for (const file of ['course.js','kana.js','grading.js','practical.js','course-fixes.js','answer-repairs.js',
  'placement.js','field-review.js','testout.js','study.js']) {
  vm.runInContext(readFileSync(new URL(file, import.meta.url), 'utf8'), controller, {filename:file})
}
const packs = [...controller.Kana.charts,...controller.Course,...controller.FieldTasks]
async function launch(path, events=[]) {
  controller.data={}
  await click('path')
  controller.data.course.events=events
  await click(path)
  return Array.from(controller.data.course.session?.queue || [])
}
async function click(path) {
  listeners.click({target:{closest:()=>({dataset:{path}})}})
  await new Promise(resolve=>setImmediate(resolve))
}
const held = new Set(variants.map(q=>q.key))
function checkOrdinary(questions,path) {
  assert(questions.length,path+' needs eligible questions')
  for (const q of questions) assert(!held.has(q.key) && !Followup.reserved(q),path+' exposed '+q.key)
}
assert.equal(variants.filter(q=>q.skill==='listening').length,3)
const audioDrill = await launch('ear')
assert.equal(audioDrill.length,5)
assert(audioDrill.every(q=>q.skill==='listening' && q.audio))
checkOrdinary(audioDrill,'ear')
for (const mode of ['short','full']) checkOrdinary(await launch(mode),mode)
const fieldIndex = packs.findIndex(p=>p.id===pick.chapter)
assert.notEqual(fieldIndex,-1)
for (const route of ['start','testout']) {
  await launch('unit/'+fieldIndex+'/0')
  await click(route)
  checkOrdinary(controller.data.course.session.queue,route)
}
const focused = q=>'reviewPrompt/'+fieldIndex+'/0/'+q.key.split('/').at(-1)
assert.deepEqual((await launch(focused(hear))).map(q=>q.key),[hear.key])
assert.deepEqual(await launch(focused(nextHear)),[])
assert.deepEqual(await launch('followup'),[])
assert.deepEqual((await launch('followup',[heard])).map(q=>q.key),[nextHear.key])
console.log('Follow-up checks passed for all 69 fresh variants, timing, evidence and chapter reports.')
