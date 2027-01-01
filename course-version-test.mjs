// Resume a v1 profile with a different lesson loaded at the same question key.
import assert from 'node:assert/strict'
import {webcrypto} from 'node:crypto'
import {readFileSync} from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'

const source = file => readFileSync(new URL(file, import.meta.url),'utf8')
const window = {crypto:webcrypto}
vm.runInNewContext(source('recovery.js').replace('Object.freeze({open,','Object.freeze({open, backup, parse,'),
  {window,TextEncoder,structuredClone})
const {backup,parse} = window.Recovery
const step = [{mode:'kana',count:1,cue:'text'}]
const profile = () => ({
  revision:1, method:'Adaptive', selected:0, count:1, run:null, sessions:[], plans:{}, previews:[],
  prefs:{first:step,fix:step,goal:6,budget:15,auto:false,guided:true,speak:false,boundary:true},
  lists:[{name:'Synthetic',words:[['ねこ','cat']]}]
})

// Run the course controller, actual grader and normal action routing.
// Only the surrounding shell and the two revisions of the lesson are fixtures.
function load(data,...questions) {
  const context = vm.createContext({
    data, ready:true, busy:false, screen:'course', day:86400000,
    Course:[{id:'sample',title:'Synthetic',units:[{title:'Sounds',questions}]}],
    Kana:{charts:[]}, escapeText:String, marker:String, option:() => '', shuffled:values => values.slice(),
    app:{addEventListener() {}},
    document:{getElementById:() => null},
    save:async () => {}, render:() => {}
  })
  context.window = context
  vm.runInContext(source('grading.js'),context)
  vm.runInContext(source('study.js').replace('window.Study={','window.Study={route,'),context)
  const {Study} = context
  Study.resume()
  return {click:Study.route,Study}
}

const original = {skill:'listening',prompt:'Choose the animal you hear.',audio:'ねこ',
  answers:['cat'],choices:['cat','dog'],complete:true,feedback:'A cat.'}
const replacement = {...original,prompt:'Choose the new animal.',audio:'いぬ',answers:['dog'],feedback:'A dog.'}

test('a restored lesson uses its saved audio, accepted answer and feedback across course updates',async () => {
  const local = profile()
  const first = load(local,structuredClone(original))
  await first.click('unit/0/0')
  await first.click('start')
  const session = local.course.session
  assert.equal(session.queue[0].audio,original.audio)
  // A successful playback updates these fields before the learner saves and closes.
  session.source = 'recording'
  session.plays = 1
  await first.click('pauseCourse')
  assert.equal(session.active,0)
  const restored = await parse(await backup(local,[]))
  const resumed = load(restored.local,structuredClone(replacement))
  const run = restored.local.course.session
  assert.equal(run.queue[0].audio,original.audio)
  assert.equal(run.queue[0].answers[0],'cat')
  assert.match(resumed.Study.view(),/Choose the animal you hear/)
  await resumed.click('answer/'+run.queue[0].choices.indexOf('cat'))
  assert.equal(run.grade.verdict,'correct')
  assert.equal(run.grade.verified,true)
  assert.equal(run.grade.key,run.queue[0].key)
  assert.equal(run.grade.skill,'listening')
  assert.equal(run.grade.source,'recording')
  assert.equal(run.grade.plays,1)
  assert.equal(run.grade.prompt,original.prompt)
  assert.deepEqual(Array.from(run.grade.reference),original.answers)
  assert.match(resumed.Study.view(),/A cat\./)
  const saved = await parse(await backup(restored.local,[]))
  const feedback = load(saved.local,structuredClone(replacement))
  const course = saved.local.course
  assert.equal(course.session.grade,course.events[0])
  assert.equal(course.session.grade,course.session.results[0])
  assert.equal(course.session.queue[0].audio,original.audio)
  assert.match(feedback.Study.view(),/A cat\./)
  assert.doesNotMatch(feedback.Study.view(),/A dog\.|Choose the new animal/)
  await feedback.click('next')
  assert.equal(course.events.length,1)
  assert.equal(course.session,null)
})

test('reading instead of listening preserves the separate evidence key after transfer',async () => {
  const local = profile()
  const first = load(local,structuredClone(original))
  await first.click('unit/0/0')
  await first.click('start')
  await first.click('showText')
  await first.click('pauseCourse')
  const restored = await parse(await backup(local,[]))
  const resumed = load(restored.local,structuredClone(replacement))
  const run = restored.local.course.session
  assert.match(resumed.Study.view(),/ねこ/)
  await resumed.click('answer/'+run.queue[0].choices.indexOf('cat'))
  const saved = await parse(await backup(restored.local,[]))
  const {grade,queue} = saved.local.course.session
  assert.equal(grade.key,queue[0].key+'/reading')
  assert.equal(grade.skill,'reading')
  assert.equal(grade.assisted,true)
  assert.equal(grade.verdict,'correct')
  assert.equal(saved.local.course.events.some(e => e.skill==='listening'),false)
})

test('a saved recognition bank retains its old alternatives without awarding a spelling result',async () => {
  const spell = (sound,kana) => ({skill:'kana spelling',prompt:'Spell '+sound,
    answers:[kana],complete:true,feedback:'Check the shape.',forceChoice:true})
  const local = profile()
  const first = load(local,spell('a','あ'),spell('i','い'))
  await first.click('unit/0/0')
  await first.click('start')
  await first.click('pauseCourse')
  const restored = await parse(await backup(local,[]))
  const resumed = load(restored.local,spell('e','え'),spell('o','お'))
  const run = restored.local.course.session
  assert.deepEqual([...run.alternatives].sort(),['あ','い'])
  await resumed.click('answer/'+run.alternatives.indexOf('あ'))
  const saved = await parse(await backup(restored.local,[]))
  const {grade,queue} = saved.local.course.session
  assert.equal(grade.key,queue[0].key+'/recognition')
  assert.equal(grade.skill,'recognition')
  assert.equal(grade.verdict,'correct')
  assert.deepEqual(Array.from(grade.reference),['あ'])
  assert.equal(saved.local.course.events.some(e => e.skill==='kana spelling'),false)
})
