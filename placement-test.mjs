import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'

const read = file => readFileSync(new URL(file,import.meta.url),'utf8')
const html = read('index.html')
const window = {}
const context = vm.createContext({window})
vm.runInContext(html.slice(html.indexOf('const escapeText='),html.indexOf('let activeClip')),context)
for (const file of ['course.js','kana.js','course-fixes.js','placement.js'])
  vm.runInContext(read(file),context)
window.CourseFixes(window.Course,window.Kana)
const {queue,adjust,panel,result} = window.Placement
const units = [...window.Kana.charts,...window.Course].flatMap((pack,i) =>
  pack.units.map((unit,n) => ({unit,pack,i,n,key:pack.id+'/'+n})))
const questions = units.flatMap(row => row.unit.questions.map((q,i) => ({
  ...q,key:row.key+'/'+i,unit:row.key,chapter:row.pack.id,section:row.unit.title
})))
const bank = skill => questions.filter(q => q.skill === skill)
const reading = bank('reading')
const profile = (extra={}) => ({course:{events:[],settings:{},...extra}})
const event = (q,extra={}) => ({key:q.key,skill:q.skill,unit:q.unit,at:1,kind:'Placement',
  verified:true,verdict:'correct',choice:!!q.choices,...extra})
const begin = (data,pool,mode='short') => ({
  kind:'Placement',queue:queue(data,pool,mode),pos:0,results:[]
})
function answer(data,run,extra={}) {
  const e = event(run.queue[run.pos],{at:run.pos+1,...extra})
  data.course.events.push(e)
  run.results.push(e)
  adjust(data,run,e,questions)
  run.pos++
}

test('recommendations explain rating, goal and recent independent misses and respect optional targets', () => {
  const data = profile({level:'some',guidance:{goal:'writing',targets:{'kana spelling':'optional'}},
    events:[event(bank('grammar')[0],{verdict:'incorrect'}),event(reading[0],{assisted:true})]})
  const before = structuredClone(data)
  const view = panel(data,questions)
  assert.match(view,/Writing<\/b> · your goal/)
  assert.match(view,/Grammar choices<\/b> · recent miss · 0 of 1/)
  assert.match(view,/Reading<\/b> · Returning · no recent checks/)
  assert.doesNotMatch(view,/Kana spelling/)
  assert.match(panel(profile({level:'new'}),questions),/Kana reading/)
  assert.match(panel(profile({level:'upper'}),questions),/Application choices/)
  assert.deepEqual(data,before)
})

test('full check samples every eligible section and skill in course order with a fresh prompt when possible', () => {
  const pool = [...questions,{...reading[0],unit:'extra',key:'extra/0',free:true},
    {...reading[0],unit:'extra',key:'extra/1',assisted:true}]
  const data = profile({events:[event(pool[0],{verified:false})]})
  const run = begin(data,pool,'full')
  const expected = new Set(questions.filter(q => q.skill !== 'speaking' && !/^Delayed/i.test(q.prompt) &&
    (!q.choices || ['grammar','practice'].includes(q.skill))).map(q => q.unit+'|'+q.skill))
  assert.deepEqual(new Set(run.queue.map(q => q.unit+'|'+q.skill)),expected)
  assert.equal(run.queue.length,expected.size)
  assert.ok(run.queue.every(q => q.key !== pool[0].key && !/^Delayed/i.test(q.prompt)))
  const before = run.queue.slice()
  answer(data,run)
  assert.deepEqual(run.queue,before)
  assert.equal(queue(data,bank('speaking'),'short').length,0)
})

test('each skill starts from its own recent evidence or the selected level', () => {
  const seen = event(reading[1])
  const data = profile({level:'upper',events:[seen]})
  const initial = queue(data,reading,'short')
  assert.equal(initial[0].unit,reading[2].unit)
  assert.equal(queue(profile({level:'new'}),reading,'short')[0].unit,reading[0].unit)
  const advanced = queue(profile({level:'upper'}),reading,'short')[0]
  assert.ok(reading.findIndex(q => q.key === advanced.key) > 2)
  data.course.events.push({...seen,at:2,verdict:'incorrect'})
  assert.equal(queue(data,reading,'short')[0].unit,reading[0].unit)
})

test('a restored quick check climbs within skill and stops after three distinct prompts', () => {
  const data = profile()
  const pool = [...reading,...bank('grammar')]
  const before = JSON.stringify(pool)
  const run = JSON.parse(JSON.stringify(begin(data,pool)))
  const other = run.queue[1]
  assert.equal(run.queue.length,2)
  for (let i=0;i<3;i++) {
    assert.equal(run.queue[i].unit,reading[i].unit)
    answer(data,run)
  }
  assert.equal(run.queue.length,4)
  assert.equal(run.queue[3],other)
  assert.equal(new Set(run.queue.map(q => q.key)).size,4)
  assert.equal(JSON.stringify(pool),before)
})

test('a miss gives one fresh diagnostic and the original gap stays visible after it succeeds', () => {
  const data = profile({level:'some'})
  const run = begin(data,reading)
  answer(data,run,{verdict:'incorrect'})
  assert.equal(run.queue.length,2)
  assert.ok(run.queue[1].diagnostic)
  const position = q => reading.findIndex(item => item.key === q.key)
  assert.ok(position(run.queue[1]) < position(run.queue[0]))
  answer(data,run)
  assert.equal(run.queue.length,2)
  const target = units.find(row => row.key === run.queue[0].unit)
  const view = result(data,run,units)
  assert.ok(view.includes('data-path="unit/'+target.i+'/'+target.n+'"'))
  assert.match(view,/Review ·/)
  assert.doesNotMatch(view,/Try test out/)
})

test('a beginner can diagnose a miss even when the first section has only one reading question', () => {
  const data = profile({level:'new'})
  const run = begin(data,reading)
  answer(data,run,{verdict:'incorrect'})
  assert.ok(run.queue[1].diagnostic)
  assert.equal(run.queue[1].key,reading[1].key)
  answer(data,run,{verdict:'incorrect'})
  assert.equal(run.queue.length,2)
})

test('one fresh success links to an unseen check and leaves test out undecided', () => {
  const data = profile({level:'new'})
  const run = begin(data,reading)
  answer(data,run)
  const view = result(data,run,units)
  const next = units.find(row => row.key === run.queue[1].unit)
  assert.ok(view.includes('data-path="unit/'+next.i+'/'+next.n+'"'))
  assert.match(view,/Try a fresh prompt/)
  assert.doesNotMatch(view,/Try test out/)
})

test('only independently checked answers adapt the queue or support test out', () => {
  for (const extra of [{assisted:true},{verified:false},{hinted:true},{choice:true},
    {selfChecked:true},{verdict:'skipped'},{verdict:'unverified'},{readInstead:true}]) {
    const data = profile()
    const run = begin(data,reading)
    answer(data,run,extra)
    assert.equal(run.queue.length,1)
    const view = result(data,run,units)
    assert.match(view,/No independent score/)
    assert.doesNotMatch(view,/Try test out/)
  }
})

test('alternate recognition and text fallbacks stay with the original skill as ungraded attempts', () => {
  for (const [skill,substitute] of [['kana spelling','recognition'],['listening','reading']]) {
    const q = bank(skill)[0]
    const run = {kind:'Placement',results:[event(q,{key:q.key+'/alternate',skill:substitute})]}
    const view = result(profile(),run,units)
    assert.ok(view.toLowerCase().includes('<h3>'+skill+'</h3>'))
    assert.match(view,/No independent score/)
    assert.doesNotMatch(view,/Try test out/)
  }
})

test('listening requires playback and respects the recording preference', () => {
  const data = profile({settings:{listen:'recorded'}})
  const pool = bank('listening')
  assert.equal(queue(data,pool,'full').length,0)
  const q = pool[0]
  const recordings = vm.runInContext('nativeReadings',context)
  recordings.set(q.audio,'sample')
  assert.equal(queue(data,pool,'full').length,1)
  for (const [source,plays,expected] of [['recording',0,false],['device speech',1,false],['recording',1,true]]) {
    const view = result(data,{kind:'Placement',results:[event(q,{source,plays})]},units)
    assert.equal(view.includes('1 of 1 fresh checks correct'),expected)
  }
  data.course.settings = {source:'clips'}
  for (const source of ['device speech','packaged speech','error','recording']) {
    const view = result(data,{kind:'Placement',results:[event(q,{source,plays:1})]},units)
    assert.equal(view.includes('1 of 1 fresh checks correct'),source === 'recording')
  }
  data.course.settings = {}
  const failed = result(data,{kind:'Placement',results:[event(q,{source:'error',plays:1})]},units)
  assert.match(failed,/No independent score/)
})

test('advice survives JSON save, separates skills and never changes completion or evidence', () => {
  const data = profile({completed:[]})
  const run = begin(data,[...reading,...bank('grammar')])
  answer(data,run)
  answer(data,run)
  answer(data,run)
  answer(data,run,{verdict:'incorrect'})
  const saved = JSON.parse(JSON.stringify({kind:run.kind,results:run.results,count:run.queue.length}))
  const before = structuredClone(data)
  const view = result(data,saved,units)
  assert.match(view,/Reading<\/h3>[^]*3 of 3 fresh checks correct[^]*Try test out ·/)
  assert.match(view,/Grammar choices<\/h3>[^]*0 of 1 fresh checks correct[^]*Review ·/)
  assert.equal(view.match(/data-path="unit\/\d+\/\d+"/g).length,2)
  assert.deepEqual(data,before)
  assert.equal(result(data,{...saved,kind:'Lesson'},units),'')
})

test('prior help or a previous alternate attempt prevents a repeated prompt counting as fresh', () => {
  const results = reading.slice(0,2).map(q => event(q,{at:10}))
  for (const prior of [{assisted:true},{verified:false},{key:reading[0].key+'/alternate'}]) {
    const data = profile({events:[event(reading[0],prior),...results]})
    const view = result(data,{kind:'Placement',results},units)
    assert.match(view,/2 of 2 correct · 1 of 1 fresh/)
    assert.doesNotMatch(view,/Try test out/)
  }
})

test('transcript and recognition keys count as prior contact even when transferred out of order', () => {
  for (const [skill,fallback] of [['kana spelling','recognition'],['listening','reading']]) {
    const pool = bank(skill)
    const exposed = pool[0]
    const prior = event(exposed,{key:exposed.key+'/'+fallback,skill:fallback,at:2,
      assisted:true,verified:false,verdict:'unverified'})
    const data = profile({events:[prior],level:'new'})
    assert.notEqual(queue(data,pool,'short')[0].key,exposed.key)
    const results = pool.slice(0,2).map(q => event(q,{at:10,plays:1,source:'recording'}))
    data.course.events = [...results,prior]
    const saved = JSON.parse(JSON.stringify({kind:'Placement',results}))
    const advice = result(data,saved,units)
    assert.match(advice,/2 of 2 correct · 1 of 1 fresh/)
    assert.doesNotMatch(advice,/Try test out/)
    const fallbackOnly = result(data,{kind:'Placement',results:[prior]},units)
    assert.ok(fallbackOnly.toLowerCase().includes('<h3>'+skill+'</h3>'))
    assert.match(fallbackOnly,/No independent score/)
  }
})

test('the newest independent result determines difficulty after an older import', () => {
  const data = profile({events:[event(reading[1],{at:10,verdict:'incorrect'}),event(reading[1],{at:2})]})
  const before = structuredClone(data)
  assert.equal(queue(data,reading,'short')[0].unit,reading[0].unit)
  assert.deepEqual(data,before)
})
