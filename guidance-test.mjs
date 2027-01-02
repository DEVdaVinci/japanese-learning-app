import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'

const read = name => readFileSync(new URL(name, import.meta.url),'utf8')
const html = read('index.html')
const window = {}
const context = vm.createContext({window})
vm.runInContext(html.slice(html.indexOf('const escapeText='),html.indexOf('let activeClip')),context)
for (const file of ['course.js','kana.js','course-fixes.js','guidance.js'])
  vm.runInContext(read(file),context)
window.CourseFixes(window.Course,window.Kana)
const {view,open} = window.Guidance
const keyFor = vm.runInContext('wordKey',context)

function fixture(packs) {
  const units = packs.flatMap((pack,i) => pack.units.map((unit,n) => ({unit,pack,n,i,key:pack.id+'/'+n})))
  const questions = units.flatMap(u => u.unit.questions.map((q,i) =>
    ({...q,key:u.key+'/'+i,unit:u.key,chapter:u.pack.id})))
  const course = {settings:{order:'book'}, events:[],completed:[],overrides:[]}
  return {units,questions,data:{course,lists:[]},log:[],readiness:{stats:[]}}
}
const result = (q,extra={}) => ({key:q.key,unit:q.unit,skill:q.skill,at:1,
  verdict:'correct',verified:true,source:'recorded',plays:1,...extra})
const pack = (id,...groups) => ({id,title:id,units:groups.map((group,n) => ({
  title:'Section '+n,questions:group.map(skill => ({skill}))
}))})
const two = () => fixture([pack('lesson-1',['reading','reading'],['listening'])])

test('real course and local lists produce correctly indexed links without changing the profile', () => {
  const state = fixture([...window.Kana.charts,...window.Course])
  context.installLessons(state.data)
  const {course} = state.data
  assert.match(view(state),/data-path="unit\/2\/0"/)
  course.level = 'new'
  assert.match(view(state),/data-path="unit\/0\/0"/)
  course.level = 'some'
  const original = structuredClone(JSON.parse(JSON.stringify(state.data)))
  const card = view(state)
  assert.match(card,/data-path="unit\/4\/0"/)
  assert.match(card,/data-path="words\/0"/)
  assert.match(card,/data-path="guidance"/)
  assert.deepEqual(JSON.parse(JSON.stringify(state.data)),original)
  course.level = 'upper'
  assert.match(view(state),/independent scenario/i)
  course.start = 'lesson-1/1'
  course.overrides.push('lesson-1/1')
  assert.match(view(state),/data-path="unit\/4\/2"/)
})

test('a verified miss reopens a completed skill and assisted retries cannot hide it', () => {
  const state = two()
  const [first,second] = state.questions
  const {course} = state.data
  course.completed.push(first.unit)
  course.events.push(result(first))
  assert.match(view(state),/data-path="unit\/0\/1"/)
  course.events.push(result(second,{at:5,verdict:'incorrect'}),result(second,{at:2}))
  for (const extra of [{assisted:true},{choice:true},{verified:false},{verdict:'unverified'},
    {key:second.key+'/alternate'},{selfRated:true},{hinted:true},{skill:'listening'}]) {
    course.events.push(result(second,{at:6,...extra}))
  }
  assert.match(view(state),/data-path="unit\/0\/0"/)
  assert.match(view(state),/1 missed/)
  assert.match(view(state),/data-path="reviewPrompt\/0\/0\/1">Retry Reading/)
  course.events.push(result(second,{at:7}))
  assert.doesNotMatch(view(state),/data-path="reviewPrompt/)
  assert.match(view(state),/data-path="unit\/0\/1"/)
})

test('focused review keeps the original prompt index and ignores assisted, alternate and optional evidence', () => {
  const state = fixture([pack('greetings',['reading']),pack('lesson-1',['grammar'],['reading','listening','grammar','writing'])])
  const {course} = state.data
  course.start = 'lesson-1/1'
  course.guidance = {targets:{reading:'optional',listening:'retain',grammar:'full',writing:'optional'}}
  const [, ,reading,audio,grammar,writing] = state.questions
  course.events.push(result(reading,{verdict:'incorrect'}),result(audio,{due:1}),
    result(grammar,{verdict:'incorrect',choice:true}),result(writing,{verdict:'incorrect'}),
    result(grammar,{at:2,assisted:true}),result(audio,{at:2,key:audio.key+'/reading',skill:'reading'}))
  const card = view(state)
  assert.match(card,/data-path="reviewPrompt\/1\/1\/1">Review Listening/)
  assert.match(card,/data-path="reviewPrompt\/1\/1\/2">Retry Grammar choices/)
  assert.doesNotMatch(card,/data-path="reviewPrompt\/1\/1\/[03]"/)
  course.events.push(result(grammar,{at:3,choice:true,formId:'v1/'+grammar.key}),
    result(audio,{at:3,delayed:true,due:Date.now()+86400000}))
  assert.match(view(state),/No open sections/)
})

test('optional checks, prompt coverage and delayed review progress separately', () => {
  const state = two()
  const {course} = state.data
  const [first,second,third] = state.questions
  course.guidance = {targets:{reading:'full'}}
  course.events.push(result(first),result(first,{at:3}))
  assert.match(view(state),/data-path="unit\/0\/0"/)
  course.guidance.targets.reading = 'optional'
  course.completed = [first.unit]
  assert.match(view(state),/data-path="unit\/0\/1"/)
  course.guidance.targets.reading = 'retain'
  course.events.push(result(second,{due:1}))
  assert.match(view(state),/delayed check is due/i)
  course.events.push(result(second,{at:8,delayed:true}))
  assert.match(view(state),/data-path="unit\/0\/1"/)
  course.events.push(result(third))
  assert.match(view(state),/No open sections/)
})

test('audio, speaking, choice and writing evidence stay separate', () => {
  const state = fixture([pack('lesson-1',['listening','writing','speaking','grammar','practice'])])
  const [audio,writing,speaking,grammar,practice] = state.questions
  const {events} = state.data.course
  events.push(result(speaking),result(grammar,{choice:true}),result(writing,{choice:true}),
    result(audio,{plays:0}),result(audio,{source:'transcript'}),result(audio,{source:'error'}),result(audio,{skill:'reading'}))
  const card = view(state)
  assert.match(card,/Listening · 0 of 1/)
  assert.match(card,/Writing · 0\/1/)
  assert.match(card,/Grammar choices · 1\/1/)
  assert.match(card,/Application choices · 0\/1/)
  events.push(result(audio),result(writing),result(practice,{choice:true}))
  assert.match(view(state),/No open sections/)
})

test('a chosen goal finds its prerequisite and respects an explicit skip', () => {
  const state = fixture([pack('greetings',['reading']),pack('lesson-1',['grammar']),pack('lesson-2',['listening'])])
  state.data.course.guidance = {goal:'listening'}
  assert.match(view(state),/data-path="unit\/1\/0"/)
  assert.match(view(state),/Prepare for/)
  state.data.course.overrides.push('lesson-1/0')
  assert.match(view(state),/data-path="unit\/2\/0"/)
})

test('due results outrank untouched sections and a verified delayed success clears the reminder', () => {
  const state = fixture([pack('greetings',['reading']),pack('advanced-1',['reading'])])
  const {course} = state.data
  course.guidance = {targets:{reading:'retain'}}
  const later = state.questions[1]
  course.events.push(result(later,{due:1}))
  assert.match(view(state),/data-path="unit\/1\/0"/)
  assert.match(view(state),/awaiting|review due/)
  course.events.push(result(later,{at:3,delayed:true,due:Date.now()+86400000}))
  assert.match(view(state),/data-path="unit\/0\/0"/)
  course.events.push(result(later,{at:4,delayed:true,due:1}))
  assert.match(view(state),/delayed check is due/i)
})

test('an explicit kana goal supersedes placement and the additional gaps link to missed sections', () => {
  const state = fixture([pack('hira',['kana reading']),pack('lesson-1',['listening']),pack('advanced-1',['writing'])])
  const {course} = state.data
  course.level = 'upper'
  course.guidance = {goal:'kana'}
  course.events.push(result(state.questions[1],{verdict:'incorrect'}))
  const card = view(state)
  assert.match(card,/data-path="unit\/0\/0"/)
  assert.match(card,/data-path="unit\/1\/0"/)
  assert.match(card,/Other sections/)
  course.start = 'advanced-1/0'
  assert.match(view(state),/data-path="unit\/2\/0"/)
  assert.doesNotMatch(view(state),/data-path="unit\/0\/0"/)
})

test('kana readiness routes a missed prompt before Lesson 3 while leaving skips available', () => {
  const state = fixture([pack('hira',['kana reading'],['kana reading']),pack('lesson-3',['reading'])])
  const [first,second] = state.questions
  state.data.course.guidance = {goal:'reading'}
  state.readiness.stats.push({title:'Hiragana',group:[first,second],pass:false})
  state.data.course.events.push(result(second,{verdict:'incorrect'}))
  assert.match(view(state),/Hiragana · 0 of 1/)
  assert.match(view(state),/data-path="unit\/0\/1"/)
  state.data.course.overrides.push(first.unit,second.unit)
  assert.match(view(state),/data-path="unit\/1\/0"/)
})

test('word prep respects exact senses, histories, the goal skill and escaped text', () => {
  const state = two()
  state.units[0].unit.example = 'がくせいです'
  state.units[0].unit.title = '<img onerror="bad">'
  const word = ['がくせい','student']
  const key = keyFor(word)
  state.data.lists = [{name:'Custom'}, {name:'<script>',id:'genki3-0-0',words:[word]}]
  const check = {skill:'listening',key,at:2,ok:true,verified:true,played:true}
  state.data.abilities = {events:[check]}
  state.log.push({key:keyFor(['がくせい','other']),kind:'meaning',at:1,ok:true},
    {key,at:2,kind:'choice',ok:true},{key,kind:'initial',mode:'en',cue:'copy',ok:true},
    {key,kind:'meaning',ok:true,selfChecked:true})
  const card = view(state)
  assert.match(card,/data-path="words\/1"/)
  assert.doesNotMatch(card,/<img|<script>/)
  assert.match(card,/&lt;script&gt;/)
  state.log.push({key,kind:'meaning',at:4,ok:true})
  assert.doesNotMatch(view(state),/data-path="words/)
  state.log.push({key,kind:'meaning',at:6,ok:false})
  assert.match(view(state),/data-path="words\/1"/)
  state.data.course.guidance = {words:'listening'}
  assert.doesNotMatch(view(state),/data-path="words/)
  check.played = false
  assert.match(view(state),/data-path="words\/1"/)
  state.log.push({key,kind:'initial',mode:'en',cue:'audio',at:8,ok:true,
    plays:[{lang:'ja',word:keyFor(['みず','water'])}]})
  assert.match(view(state),/data-path="words\/1"/)
  state.log.push({key,kind:'initial',mode:'en',cue:'audio',at:9,ok:true,plays:[{lang:'ja',word:key}]})
  assert.doesNotMatch(view(state),/data-path="words/)
  state.log.push({key,kind:'initial',mode:'en',cue:'audio',at:10,ok:false,plays:[{lang:'ja',word:key}]})
  assert.match(view(state),/data-path="words\/1"/)
  state.data.course.guidance.prep = false
  assert.doesNotMatch(view(state),/data-path="words/)
})

test('vocabulary order is independent per lesson and respects word mastery, pins and skips', () => {
  const state = fixture([pack('lesson-1',['grammar']),pack('lesson-2',['grammar'])])
  const word = ['がくせい','student']
  for (const row of state.units) row.unit.example = 'がくせいです'
  state.data.lists = [0,1].map(n => ({id:'genki3-'+n+'-0',name:'List '+n,words:[word]}))
  const {course} = state.data
  course.guidance = {prep:false,lessonPrep:{1:'first',2:'section'}}
  const first = view(state)
  assert.match(first,/class="primary" data-path="words\/0"/)
  assert.match(first,/data-path="unit\/0\/0"/)
  assert.match(first,/focus on the sentence pattern/)
  state.log.push({key:keyFor(word),kind:'meaning',at:1,ok:true})
  assert.doesNotMatch(view(state),/data-path="words\//)
  state.log.push({key:keyFor(word),kind:'meaning',at:2,ok:false})
  assert.match(view(state),/data-path="words\/0"/)
  course.overrides.push('lesson-1/0')
  course.guidance.prep = true
  course.guidance.goal = 'words'
  assert.doesNotMatch(view(state),/data-path="words\//)
  course.guidance.lessonPrep[2] = 'default'
  assert.match(view(state),/data-path="words\/1"/)
  course.start = 'lesson-2/0'
  course.overrides = []
  assert.match(view(state),/data-path="words\/1"/)
})

test('settings save once, restore prior values on failure, and refresh only after persistence', async () => {
  const {data,units} = two()
  const form = {elements:[{}],querySelector:() => ({})}
  const dialog = {querySelector:() => form,setAttribute(){},showModal(){},close(){this.closed=true}}
  context.document = {querySelector:() => null,createElement:() => dialog,body:{append(){}}}
  context.FormData = class extends Map {
    constructor(){super([['goal','reading'],['level','new'],['words','production'],['reading','full'],['prep-1','first']])}
  }
  let calls = 0, updates = 0
  const save = async () => {if (++calls === 1) throw Error('write failed')}
  open({data,units,save,refresh:() => updates++})
  assert.match(dialog.innerHTML,/aria|<legend>/)
  assert.equal(dialog.innerHTML.match(/name="prep-1"/g).length,1)
  const submit = () => form.onsubmit({preventDefault(){}})
  await submit()
  assert.equal(data.course.guidance,undefined)
  assert.equal(updates,0)
  await Promise.all([submit(),submit()])
  assert.equal(calls,2)
  assert.equal(updates,1)
  assert.equal(dialog.closed,true)
  assert.equal(data.course.guidance.targets.reading,'full')
  assert.equal(data.course.guidance.prep,false)
  assert.deepEqual({...data.course.guidance.lessonPrep},{1:'first'})
})
