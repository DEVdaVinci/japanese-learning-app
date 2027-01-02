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
  vm.runInContext(source('study.js').replace('window.Study={','window.Study={route,due,independentHistory,questions,'),context)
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

const day = 86400000
const attempt = (q,at,extra={}) => ({
  key:q.key, unit:q.unit, skill:q.skill, at, verified:true, verdict:'correct', choice:!!q.choices, ...extra
})

test('a first skip reaches ordinary review after the minimum delay and stays ungraded',async () => {
  const local = profile()
  const {click,Study} = load(local,reading)
  await click('reviewPrompt/0/0/0')
  await click('pass')
  const skip = local.course.events[0]
  assert.equal(skip.verdict,'skipped')
  assert.equal(skip.verified,false)
  assert.equal(skip.due,skip.at+day)
  await click('next')
  assert.equal(Study.due().length,0)
  skip.at -= 2*day
  skip.startedAt -= 2*day
  skip.due -= 2*day
  assert.equal(Study.due().length,1)
  await click('due')
  assert.equal(local.course.session.queue.length,1)
  assert.equal(local.course.session.queue[0].key,skip.key)
  await click('answer/0')
  const retry = local.course.events.at(-1)
  assert.equal(retry.verified,true)
  assert.equal(retry.delayed,false,'A skip left no earlier independent answer')
  assert.equal(Study.due().length,0)
  assert.equal(skip.verdict,'skipped')
})

test('ordinary review hides retired, reserved, free and oral keys even from older profiles',async () => {
  const local = profile()
  const reserved = {...second,prompt:'Delayed check'}
  const {click,Study} = load(local,reading,reserved,{...second,free:true},{...second,skill:'speaking'})
  await click('unit/0/0')
  const [normal,...excluded] = Study.questions()
  local.course.events = [...excluded,{...normal,key:'sample/0/999'}].map(q => attempt(q,1,{due:2}))
  assert.equal(Study.due().length,0)
  local.course.events.push(attempt(normal,6,{due:Date.now()+day}),attempt(normal,3,{due:4}))
  assert.equal(Study.due().length,0,'An older import cannot reopen a newer scheduled attempt')
  local.course.events.push(attempt(normal,8,{due:9}))
  await click('due')
  assert.deepEqual(Array.from(local.course.session.queue,q=>q.key),[normal.key])
})

test('a reserved response stays exclusive to the seven-day check and never adds a second ordinary deadline',async () => {
  const local = profile()
  const reserved = {...second,prompt:'Delayed check'}
  const {click,Study} = load(local,reading,reserved)
  await click('unit/0/0')
  const [q,later] = Study.questions()
  local.course.events.push(attempt(q,Date.now()-8*day))
  await click('followup')
  const run = local.course.session
  assert.equal(run.queue.length,1)
  assert.equal(run.queue[0].key,later.key)
  await click('answer/1')
  assert.equal(run.grade.verified,true)
  assert.equal(run.grade.followup,true)
  assert.equal(run.grade.due,null)
  assert.equal(run.grade.interval,0)
  await click('next')
  assert.equal(Study.due().length,0)
})

test('retention requires a prior check of this skill and no more recent contact, in either event order',async () => {
  for (const scenario of ['same','other','wrongSkill','help','recent','recentImported','otherUnit']) {
    const local = profile()
    const {click,Study} = load(local,reading,second)
    await click('reviewPrompt/0/0/0')
    const run = local.course.session
    const [q,other] = Study.questions()
    const old = run.started - 8*day
    const earlier = attempt(q,old)
    const recent = attempt(other,run.started-1,{assisted:true})
    const history = {same:[earlier],other:[attempt(other,old)],wrongSkill:[{...earlier,skill:'writing'}],
      help:[{...earlier,assisted:true}],recent:[earlier,recent],recentImported:[recent,earlier],
      otherUnit:[earlier,{...recent,key:'sample/1/0',unit:'sample/1'}]}
    local.course.events = history[scenario]
    const before = structuredClone(local.course.events)
    await click('answer/0')
    assert.equal(run.grade.delayed,scenario==='same'||scenario==='otherUnit',scenario)
    assert.deepEqual(local.course.events.slice(0,-1),before)
  }
})

test('a transferred listening verdict without confirmed playback cannot establish a delayed baseline',async () => {
  for (const evidence of [{source:'handoff'},{source:'error',plays:1},{source:'recording',plays:0},
    {source:'recording',plays:1}]) {
    const local = profile()
    const {click,Study} = load(local,original)
    await click('reviewPrompt/0/0/0')
    const run = local.course.session
    const [q] = Study.questions()
    const previous = attempt(q,run.started - 8*day,evidence)
    local.course.events.push(previous)
    const valid = evidence.source==='recording' && evidence.plays===1
    assert.equal(Study.independentHistory([previous],[q]).size,valid?1:0)
    await click('audio')
    await click('answer/0')
    assert.equal(run.grade.skill,'listening')
    assert.equal(run.grade.verified,true)
    assert.equal(run.grade.delayed,valid)
  }
})

test('transcript reminders reopen in assisted reading and cannot resolve a listening reminder',async () => {
  const local = profile()
  const {click,Study} = load(local,original)
  await click('unit/0/0')
  const [q] = Study.questions()
  const old = Date.now()-8*day
  const listen = attempt(q,old,{source:'recording',plays:1,due:old+2*day})
  const transcript = attempt(q,old,{key:q.key+'/reading',skill:'reading',source:'transcript',
    assisted:true,due:old+day})
  local.course.events.push(listen,transcript)
  await click('due')
  const run = local.course.session
  assert.equal(run.queue.length,2)
  assert.equal(run.queue[0].transcript,true)
  assert.equal(run.text,true)
  await click('answer/0')
  assert.equal(run.grade.key,transcript.key)
  assert.equal(run.grade.skill,'reading')
  assert.equal(run.grade.assisted,true)
  assert.equal(run.grade.delayed,false)
  assert.equal(Study.due().length,1)
  assert.equal(Study.due()[0].key,q.key)
  await click('next')
  assert.equal(run.text,false)
  assert.equal(run.plays,0)
  assert.equal(run.assisted,false)
  await click('audio')
  await click('answer/0')
  assert.equal(run.grade.skill,'listening')
  assert.equal(run.grade.delayed,false,'The transcript was just shown')
  assert.equal(Study.due().length,0)
})

test('recognition and typed spelling keep independent timelines and separate review routes',async () => {
  const local = profile()
  const spelling = kana => ({skill:'kana spelling',prompt:'Type the character.',answers:[kana],complete:true})
  const {click,Study} = load(local,spelling('あ'),spelling('い'))
  await click('unit/0/0')
  const [q] = Study.questions()
  const old = Date.now()-8*day
  const recognition = attempt(q,old,{key:q.key+'/recognition',skill:'recognition',choice:true,due:old+day})
  local.course.events.push(recognition)
  const history = Study.independentHistory(local.course.events,[q])
  assert.equal(history.get(recognition.key),recognition)
  assert.equal(history.has(q.key),false)
  await click('due')
  const run = local.course.session
  assert.equal(run.queue[0].forceChoice,true)
  assert.deepEqual(Array.from(run.alternatives),['あ','い'])
  const choices = Study.view()
  assert.match(choices,/data-path="answer\/0">あ<\/button>/)
  assert.match(choices,/data-path="answer\/1">い<\/button>/)
  assert.doesNotMatch(choices,/id="courseAnswer"/)
  await click('answer/0')
  assert.equal(run.grade.key,recognition.key)
  assert.equal(run.grade.delayed,true)
  assert.equal(Study.independentHistory(local.course.events,[q]).has(q.key),false)
})

test('forcing choices in review does not change the next typed spelling check',async () => {
  const local = profile()
  const spell = kana => ({skill:'kana spelling',prompt:'Spell it.',answers:[kana],complete:true})
  const {click,Study} = load(local,spell('あ'),spell('い'))
  await click('unit/0/0')
  const [q,typed] = Study.questions()
  const old = Date.now()-8*day
  local.course.events.push(
    attempt(q,old,{key:q.key+'/recognition',skill:'recognition',choice:true,due:old+day}),
    attempt(typed,old,{due:old+2*day}))
  await click('due')
  const run = local.course.session
  assert.match(Study.view(),/data-path="answer\/0">あ<\/button>/)
  await click('answer/0')
  await click('next')
  assert.equal(run.queue[1].key,typed.key)
  assert.equal(run.alternatives,null)
  assert.match(Study.view(),/id="courseAnswer"/)
  assert.doesNotMatch(Study.view(),/data-path="answer\//)
})

test('a legacy alternate kana key opens one recognition check and will not stay overdue after answering',async () => {
  const spelling = kana => ({skill:'kana spelling',prompt:'Spell the sound.',answers:[kana],complete:true})
  const local = profile()
  const {click,Study} = load(local,spelling('あ'),spelling('い'),reading)
  await click('unit/0/0')
  const [q,,other] = Study.questions()
  const old = Date.now()-8*day
  const alias = attempt(q,old,{key:q.key+'/alternate',skill:'recognition',choice:true,due:old+day})
  const originalRow = structuredClone(alias)
  local.course.events.push(alias,
    attempt(other,old,{key:other.key+'/alternate',skill:'recognition',choice:true,due:old+day}),
    attempt(q,old,{key:q.key+'/alternate',skill:'reading',choice:false,due:old+day}),
    attempt(other,old,{key:other.key+'/recognition',skill:'recognition',choice:true,due:old+day}))
  assert.equal(Study.due().length,1,'Only the compatible kana choice result can open')
  await click('due')
  const run = local.course.session
  assert.equal(run.queue.length,1)
  assert.equal(run.queue[0].key,q.key)
  assert.deepEqual(Array.from(run.alternatives),['あ','い'])
  assert.match(Study.view(),/data-path="answer\/0">あ<\/button>/)
  await click('answer/0')
  assert.equal(run.grade.key,q.key+'/recognition')
  assert.equal(run.grade.skill,'recognition')
  assert.equal(run.grade.delayed,true)
  assert.equal(Study.due().length,0,'The new recognition result replaces the old review deadline')
  assert.deepEqual(alias,originalRow)
  assert.equal(Study.independentHistory(local.course.events,[q]).has(q.key),false)
})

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
