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
  return loadPack(data,undefined,...questions)
}
function loadPack(data,version,...questions) {
  const played = []
  const context = vm.createContext({
    data, ready:true, busy:false, screen:'course', day:86400000,
    Course:[{id:'sample',title:'Synthetic',units:[{title:'Sounds',questions,example:'A synthetic example.',explain:'Check the pattern.'}]}],
    Packs:version ? {version} : undefined,
    nativeReadings:new Map(), playId:0, stopAudio:() => {}, activeClip:null,
    CourseAudio:{[original.audio]:'synthetic.ogg'}, changePlayback:() => {},
    Audio:class {
      async play() { played.push(true) }
    },
    Kana:{charts:[]}, escapeText:String, marker:String, option:() => '', shuffled:values => values.slice(),
    app:{addEventListener() {}},
    document:{getElementById:() => null},
    save:async () => {}, render:() => {}, confirm:() => true
  })
  context.window = context
  vm.runInContext(source('grading.js'),context)
  vm.runInContext(source('field-review.js'),context)
  vm.runInContext(source('study.js').replace('window.Study={','window.Study={route,'),context)
  const {Study} = context
  Study.resume()
  return {click:Study.route,Study,played}
}

const original = {skill:'listening',prompt:'Choose the animal you hear.',audio:'ねこ',
  answers:['cat'],choices:['cat','dog'],complete:true,feedback:'A cat.'}
const replacement = {...original,prompt:'Choose the new animal.',audio:'いぬ',answers:['dog'],feedback:'A dog.'}
const reading = {skill:'reading',prompt:'Read the first word.',answers:['cat'],
  choices:['cat','dog'],complete:true,feedback:'First explanation.'}
const second = {...reading,prompt:'Read the second word.',answers:['dog'],feedback:'Second explanation.'}

test('each recommendation opens its own prompt and an unaided answer leaves the unit incomplete',async () => {
  for(const i of [0,1]){
    const local = profile()
    const {click,Study} = loadPack(local,'0.5.2',reading,second)
    const q = [reading,second][i]
    await click('reviewPrompt/0/0/'+i)
    const run = local.course.session
    assert.ok(run,'the review route should start a session')
    assert.equal(run.queue.length,1)
    assert.equal(run.queue[0].key,'sample/0/'+i)
    assert.equal(run.queue[0].prompt,q.prompt)
    assert.ok(Study.view().includes(q.prompt))
    await click('answer/'+run.queue[0].choices.indexOf(q.answers[0]))
    assert.equal(run.grade.key,run.queue[0].key)
    assert.equal(run.grade.verified,true)
    assert.equal(run.grade.assisted,false)
    assert.equal(run.grade.verdict,'correct')
    await click('next')
    assert.equal(local.course.session,null)
    assert.equal(local.course.events.length,1)
    assert.equal(local.course.completed.includes('sample/0'),false)
  }
})

test('focused links cannot open reserved follow-ups or replace an unfinished answer',async () => {
  const local = profile()
  const reserved = {...second,prompt:'Delayed check'}
  const {click} = loadPack(local,'0.5.2',reading,reserved,second)
  await click('reviewPrompt/0/0/1')
  assert.equal(local.course.session,undefined)
  await click('reviewPrompt/0/0/0')
  const saved = local.course.session
  saved.draft = 'partial'
  await click('reviewPrompt/0/0/2')
  assert.equal(local.course.session,saved)
  assert.equal(saved.draft,'partial')
  assert.equal(saved.queue[0].prompt,reading.prompt)
})

test('mix and optional self-check remain independent, including older profiles without either flag',async () => {
  const oral = {skill:'speaking',prompt:'Give a reply.',answers:['はい'],feedback:'A model reply.'}
  for(const [mix,selfCheck] of [[true,false],[false,true],[undefined,undefined]]){
    const local = profile()
    const {click,Study} = load(local,oral)
    await click('unit/0/0')
    const preferences = local.course.settings
    if(mix===undefined)delete preferences.mix
    else preferences.mix = mix
    if(selfCheck===undefined)delete preferences.selfCheck
    else preferences.selfCheck = selfCheck
    await click('start')
    const run = local.course.session
    assert.equal(run.queue.length,mix?2:1)
    assert.equal(run.queue.some(q=>q.free),!!mix)
    await click('model')
    assert.equal(run.grade.verified,false)
    assert.equal(Study.view().includes('data-path="selfCheck"'),!!selfCheck)
    await click('selfCheck')
    if(selfCheck) {
      assert.equal(run.grade.selfChecked,true)
      assert.equal(run.grade.verified,false)
      assert.equal(run.grade.verdict,'unverified')
    } else assert.equal(run.grade.selfChecked,undefined)
    const saved = await parse(await backup(local,[]))
    assert.equal(saved.local.course.settings.mix,mix)
    assert.equal(saved.local.course.settings.selfCheck,selfCheck)
    assert.equal(saved.local.course.events[0].verified,false)
  }
})

test('a disputed grade retains the legacy rating option until the learner disables it',async () => {
  for(const selfCheck of [undefined,false,true]) {
    const local = profile()
    const {click,Study} = load(local,reading)
    await click('unit/0/0')
    if(selfCheck!==undefined)local.course.settings.selfCheck = selfCheck
    await click('start')
    await click('answer/0')
    const grade = local.course.session.grade
    assert.equal(grade.verified,true)
    assert.doesNotMatch(Study.view(),/data-path="selfCheck"/)
    await click('dispute')
    assert.equal(grade.verified,false)
    assert.equal(Study.view().includes('data-path="selfCheck"'),selfCheck!==false)
    await click('selfCheck')
    assert.equal(!!grade.selfChecked,selfCheck!==false)
    assert.equal(grade.verified,false)
    assert.equal(grade.original,'correct')
  }
})

test('a changed pack cannot rewrite a saved text queue or its version',async () => {
  const local = profile()
  const first = loadPack(local,'0.5.2',reading,second)
  await first.click('unit/0/0')
  await first.click('start')
  assert.equal(local.course.session.courseVersion,'0.5.2')
  await first.click('pauseCourse')
  const restored = await parse(await backup(local,[]))
  const course = restored.local.course
  const resumed = loadPack(restored.local,'0.5.3',second,reading)
  const saved = course.session
  assert.equal(saved.courseVersion,'0.5.2')
  assert.ok(resumed.Study.view().includes(reading.prompt))
  await resumed.click('answer/'+saved.queue[0].choices.indexOf('cat'))
  assert.equal(saved.grade.verdict,'correct')
  assert.ok(resumed.Study.view().includes(reading.feedback))
  await resumed.click('next')
  assert.equal(saved.queue[saved.pos].prompt,second.prompt)
  assert.equal(saved.courseVersion,'0.5.2')
  await resumed.click('end')
  await resumed.click('unit/0/0')
  await resumed.click('start')
  assert.equal(course.session.courseVersion,'0.5.3')
  assert.equal(course.session.queue[0].prompt,second.prompt)
})

test('a transferred listening prompt requires the matching course pack for playback credit',async () => {
  const local = profile()
  const first = loadPack(local,'0.5.2',original)
  await first.click('unit/0/0')
  await first.click('start')
  await first.click('pauseCourse')
  const file = await backup(local,[])
  for(const version of ['0.5.2','0.5.3']) {
    const {local} = await parse(file)
    const same = version==='0.5.2'
    const resumed = loadPack(local,version,same?original:replacement)
    const run = local.course.session
    assert.equal(run.courseVersion,'0.5.2')
    assert.equal(run.queue[0].audio,original.audio)
    const view = resumed.Study.view()
    if(same)assert.match(view,/data-path="audio"/)
    else {
      assert.match(view,/0\.5\.2/)
      assert.doesNotMatch(view,/data-path="audio"/)
    }
    await resumed.click('audio')
    assert.equal(resumed.played.length,same?1:0)
    assert.equal(run.plays,same?1:0)
    if(!same) {
      await resumed.click('showText')
      assert.ok(resumed.Study.view().includes(original.audio))
    }
    await resumed.click('answer/'+run.queue[0].choices.indexOf('cat'))
    assert.equal(run.grade.verdict,'correct')
    assert.equal(run.grade.skill,same?'listening':'reading')
    assert.equal(run.grade.assisted,!same)
    assert.equal(run.courseVersion,'0.5.2')
  }
})

test('a lesson saved before pack versioning can resume without being relabelled',async () => {
  const local = profile()
  const first = load(local,reading)
  await first.click('unit/0/0')
  await first.click('start')
  await first.click('pauseCourse')
  assert.equal(local.course.session.courseVersion,undefined)
  const restored = await parse(await backup(local,[]))
  const resumed = loadPack(restored.local,'0.5.2',second)
  const saved = restored.local.course.session
  assert.equal(saved.courseVersion,undefined)
  assert.ok(resumed.Study.view().includes(reading.prompt))
  await resumed.click('answer/'+saved.queue[0].choices.indexOf('cat'))
  assert.equal(saved.grade.verdict,'correct')
  await resumed.click('next')
  await resumed.click('unit/0/0')
  await resumed.click('start')
  assert.equal(restored.local.course.session.courseVersion,'0.5.2')
})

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
