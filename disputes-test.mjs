import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'

const read = file => readFileSync(new URL(file, import.meta.url),'utf8')
const window = {}
const context = vm.createContext({
  window,escapeText:s => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
})
for (const file of ['field-review.js','disputes.js']) vm.runInContext(read(file),context)
const {controls,configure,flag,report,action,panel,rating,observe} = window.Disputes
const row = (n,extra={}) => ({unit:'sample/2',key:'sample/2/'+n,skill:'reading',
  prompt:'Read '+n,section:'Synthetic',answers:['ねこ'],complete:true,...extra})
const attempt = (q,extra={}) => ({...q,at:123456,startedAt:123450,verified:true,verdict:'incorrect',
  due:321000,interval:4,reason:'Strict answer',rationale:'Recall in four days',close:true,transfer:true,
  delayed:true,reference:q.answers.slice(),input:'<b>my answer</b>',...extra})
const profile = e => ({events:[e],settings:{},completed:[]})
const pick = (s,items) => action(s,'dispute/recheck/0',items).queue?.[0]

test('evidence first is the default, double flagging cannot overwrite the original result or schedule', () => {
  const e = attempt(row(0))
  const s = profile(e)
  assert.equal(flag(e,s),true)
  assert.equal(flag(e,s),false)
  assert.equal(e.disputePolicy,'evidence')
  assert.equal(e.original,'incorrect')
  assert.equal(e.originalDue,321000)
  assert.equal(e.originalInterval,4)
  assert.equal(e.originalRationale,'Recall in four days')
  assert.equal(e.originalReason,'Strict answer')
  assert(e.originalClose && e.originalTransfer && e.originalDelayed)
  assert.equal(e.verdict,'unverified')
  assert.equal(e.verified,false)
  assert.equal(e.due,null)
  assert.equal(e.interval,0)
  assert(!e.transfer && !e.delayed)
  assert.match(panel(e,s),/Evidence first/)
  assert.doesNotMatch(report(s,[row(0)]),/<b>my answer/)
  assert.match(report(s,[row(0)]),/&lt;b&gt;my answer/)
  assert.equal(action(s,'dispute/rate/0/yes',[]).handled,false)
  assert.equal(action(s,'dispute/key/0',[]).handled,false)
  const blank = attempt(row(0),{verified:false,verdict:'skipped'})
  assert.equal(flag(blank,s),false)
  assert.equal(blank.original,undefined)
})

test('policies are skill-specific snapshots, and personal judgments never grant independent credit', () => {
  const e = attempt(row(0))
  const s = profile(e)
  assert.equal(configure(s,'reading','personal'),true)
  assert.equal(configure(s,'grammar','key'),true)
  assert.equal(configure(s,'__proto__','personal'),false)
  assert.equal(configure(s,'reading','always-pass'),false)
  assert.match(controls(s,[row(0)]),/data-dispute-skill="reading"/)
  flag(e,s)
  configure(s,'reading','key')
  assert.equal(e.disputePolicy,'personal')
  for (const vote of ['yes','no','unsure']) {
    assert(action(s,'dispute/rate/0/'+vote,[]).handled)
    assert.equal(e.personalJudgment,vote)
    assert.equal(e.original,'incorrect')
    assert.equal(e.verified,false)
    assert.equal(e.due,null)
    assert.equal(e.originalDue,321000)
  }
  s.settings.selfCheck = false
  assert.equal(action(s,'dispute/rate/0/yes',[]).handled,false)
  assert.doesNotMatch(panel(e,s),/dispute\/rate/)
  const grade = attempt(row(1,{skill:'grammar'}),{verdict:'correct'})
  s.events.push(grade)
  flag(grade,s)
  assert.doesNotMatch(panel(grade,s),/Correct \(reviewed key\)/)
  assert(action(s,'dispute/key/1',[]).handled)
  Object.assign(grade,{selfChecked:true,rating:'unsure',ratedAt:234})
  rating(grade)
  assert.match(panel(grade,s),/Correct \(reviewed key\)/)
  assert.match(panel(grade,s),/My judgment · Unsure/)
  assert.equal(grade.verified,false)
  assert.equal(grade.verdict,'unverified')
  assert.equal(grade.original,'correct')
  assert.equal(grade.due,null)
  assert.equal(action(s,'dispute/key/1',[]).handled,false)
  assert.equal(action(s,'dispute/key/1/yes',[]).handled,false)
  assert.equal(action(s,'dispute/rate/000/yes',[]).handled,false)
})

test('fresh retry excludes all prior exposures, reserved and unrelated checks, and blocks paused checks', () => {
  const original = row(0)
  const e = attempt(original)
  const s = profile(e)
  flag(e,s)
  const items = [original,row(1,{prompt:'Delayed check'}),row(2,{prompt:'Transfer · a new situation'}),
    row(3,{assisted:true}),row(4,{free:true}),row(5,{unit:'sample/3'}),row(6,{objective:'other'}),
    row(7,{skill:'grammar'}),row(8,{prompt:original.prompt}),row(9),row(10)]
  s.events.push(attempt(row(9),{key:'sample/2/9/reading',verified:false,verdict:'skipped'}))
  for (const k of ['session','assessment']) {
    s[k] = {}
    assert.equal(pick(s,items),undefined)
    delete s[k]
  }
  const candidate = pick(s,items)
  assert.equal(candidate.key,items[10].key)
  assert.equal(items[10].disputeCheck,undefined)
  assert.equal(pick(s,items.slice(0,10)),undefined)
  for (const extra of [{assisted:true},{hinted:true},{selfChecked:true},{verified:false},{kind:'Lesson'}]) {
    const result = attempt(candidate,{kind:'Independent recheck',...extra})
    observe(s,result,candidate)
    assert.equal(result.recheckFor,undefined)
  }
  const retry = attempt(candidate,{kind:'Independent recheck',at:123500,verdict:'correct'})
  s.events.push(retry)
  observe(s,retry,candidate)
  assert.equal(retry.recheckFor,candidate.disputeCheck)
  assert.match(report(s,items),/Independent recheck · Correct/)
  assert.equal(e.verified,false)
  assert.equal(e.due,null)
  assert.equal(pick(s,items),undefined)
  flag(retry,s)
  assert.doesNotMatch(report(s,items),/Independent recheck · Correct/)
})

test('a new written form stays separate and cannot consume reserved follow-ups or repeat exposure', () => {
  const base = row(0)
  const e = attempt(base)
  const s = profile(e)
  flag(e,s)
  const form = {...base,prompt:'Another check',formId:'v1/'+base.key}
  window.Testout = {forms:() => [form]}
  try {
    assert.equal(pick(s,[base]).formId,form.formId)
    assert.equal(pick(s,[{...base,prompt:'Delayed check'}]),undefined)
    s.events.push(attempt(form,{verified:false,verdict:'skipped'}))
    assert.equal(pick(s,[base]),undefined)
  } finally { delete window.Testout }
})
