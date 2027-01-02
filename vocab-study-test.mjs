import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'

const read = file => readFileSync(new URL(file,import.meta.url),'utf8')
const html = read('index.html')
const source = read('vocab-study.js')

// Use only static curriculum and pure functions. All events and storage are synthetic.
function fixture(extra={}) {
  const context = vm.createContext({window:{}, ...extra})
  vm.runInContext(html.slice(html.indexOf('const escapeText='),html.indexOf('const genki =')),context)
  vm.runInContext(html.slice(html.indexOf('const genki ='),html.indexOf('const nativeReadings')),context)
  vm.runInContext(source.replace('window.WordWorkshop =',
    'window.unit = {catalog,answers,choices,judge,lastContacts,available,record,append,listen,wordKey,lessons:catalog(genki)}; window.WordWorkshop ='),context)
  return context
}
const {window:{unit}} = fixture()
const {lessons,answers,choices,judge,lastContacts,available,record,append,wordKey} = unit
const rows = lessons.flatMap(l=>l.rows)
const synthetic = {key:'synthetic',word:['みず','water','drinking water'],lesson:0}
const day = 86400000

test('each of 180 lesson slots has a distinct pair of complete prompts and a stable identity', () => {
  assert.equal(lessons.length,3)
  assert.equal(rows.length,180)
  const frames = new Set()
  for (const row of rows) {
    assert.equal(row.key,wordKey(row.word))
    assert.equal(row.frames?.length,2,row.word[0])
    for (const sentence of row.frames) {
      assert.equal(sentence.split('___').length,2,sentence)
      assert.match(sentence,/[ぁ-んァ-ン一-龯]/u)
      assert.ok(!frames.has(sentence),sentence)
      frames.add(sentence)
    }
    for (const mode of ['production','context','application','reading','listening']) {
      for (const text of answers(row.word,mode))
        assert.equal(judge(row.word,mode,text,{played:true,gapMs:day}),'correct',row.word[0])
    }
    const options = choices(row,lessons[row.lesson].rows)
    assert.equal(new Set(options).size,4)
    assert.ok(options.includes(row.word[1]))
    assert.equal(options.filter(opt=>row.word.slice(1).includes(opt)).length,1)
  }
})

test('direct evidence is consumed by the existing skill summary without creating a separate schedule', () => {
  const context = fixture()
  vm.runInContext(read('abilities.js').replace('window.Abilities =','window.stats = summarize; window.Abilities ='),context)
  const checks = [
    record(synthetic,'production','みず',{},1),
    record(synthetic,'verify','みず',{ms:1,limitMs:1000,unaided:false},2),
    record(synthetic,'recognition','tea',{options:['water','tea']},3),
    record(synthetic,'listening','water',{played:false},4),
    record(synthetic,'listening','water',{played:true},5),
    record(synthetic,'application','みず',{gapMs:day},6),
    record(synthetic,'reading','water',{},7)
  ]
  const result = context.window.stats([],checks,{thresholds:[1,3,5]})
  for (const skill of ['production','reading','context','listening']) {
    assert.equal(result.scores[skill].total,1)
    assert.equal(result.scores[skill].right,1)
  }
  assert.equal(result.history.filter(e=>e.ok===false).length,1)
  assert.equal(result.history.filter(e=>e.ok===null).length,2)
  assert.equal(result.history.find(e=>e.ok===false).skill,'recognition')
})

// Minimal synthetic dialog to exercise public entry points without loading storage.
function workshop(extra={}) {
  const controls = new Map()
  const area = {querySelector:find,querySelectorAll:()=>[]}
  function find(selector) {
    if (selector === 'article') return area
    if (!controls.has(selector)) controls.set(selector,{focus(){}})
    return controls.get(selector)
  }
  const dialog = {
    querySelector:find, showModal(){this.open=true}, remove(){},
    close(){this.open=false; this.onclose()}
  }
  const document = {
    body:{append(){}},createElement:()=>dialog,querySelector:()=>null,
    addEventListener(){},removeEventListener(){}
  }
  dialog.setAttribute = () => {}
  const data = {lists:[{id:'genki3-0-0'}],selected:0}
  let saves = 0
  let ms = 0
  const context = fixture({document,performance:{now:()=>ms},setInterval:()=>1,clearInterval(){},...extra})
  const {WordWorkshop} = context.window
  const log = []
  WordWorkshop.open({data,log,save:async()=>{saves++}})
  const click = id => find('[data-work="'+id+'"]').onclick()
  const submit = value => {
    find('input').value = value
    find('form').onsubmit({preventDefault(){}})
  }
  return {area,find,data,log,click,submit,advance:n=>{ms+=n},saves:()=>saves}
}

test('public dialog commits a delayed answer once, renders feedback and removes it from the eligible pool', async () => {
  const ui = workshop()
  const first = lessons[0].rows[0]
  ui.log.push({key:first.key,at:Date.now()-day})
  ui.click('refresh')
  ui.click('application')
  assert.ok(ui.area.innerHTML.includes(first.frames[1].split('___')[1]))
  ui.submit(first.word[0])
  ui.submit(first.word[0])
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(ui.saves(),1)
  assert.equal(ui.log.length,1)
  assert.equal(ui.data.abilities.events[0].skill,'context')
  assert.equal(ui.data.abilities.events[0].verified,true)
  assert.match(ui.area.innerHTML,/Correct/)
  ui.click('next')
  ui.click('menu')
  assert.match(ui.area.innerHTML,/0 of 9/)
  ui.click('close')
})

test('public check timer measures submission, skip and interrupted attempts stay unscored', async () => {
  const ui = workshop()
  ui.click('verify')
  ui.advance(21000)
  ui.find('[type=checkbox]').checked = true
  ui.submit('みず')
  await new Promise(resolve=>setImmediate(resolve))
  const [event] = ui.data.abilities.events
  assert.equal(event.ms,21000)
  assert.equal(event.verified,false)
  ui.click('next')
  await ui.click('skip')
  assert.equal(ui.data.abilities.events[1].skipped,true)
  ui.click('next')
  ui.find('input').onpaste()
  ui.submit('みず')
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(ui.data.abilities.events[2].assisted,true)
  assert.equal(ui.data.abilities.events[2].ok,null)
  ui.click('close')
})

test('failed audio keeps the listening form locked and permits an unscored skip', async () => {
  const ui = workshop({nativeReadings:new Map()})
  ui.click('listening')
  ui.click('play')
  assert.match(ui.find('[role=status]').textContent,/unavailable/i)
  ui.submit('water')
  assert.equal(ui.saves(),0)
  await ui.click('skip')
  assert.equal(ui.data.abilities.events[0].ok,null)
  assert.equal(ui.data.abilities.events[0].played,false)
  ui.click('close')
})

test('exact variants and retained unknowns keep near misses and ambiguous translations unscored', () => {
  const grade = (mode,input,attempt={}) => judge(synthetic.word,mode,input,attempt)
  assert.equal(grade('reading','  Drinking   WATER '),'correct')
  assert.equal(grade('context','水'),'correct')
  assert.equal(grade('production','みす'),'unverified')
  assert.equal(grade('production','みずです'),'unverified')
  assert.equal(grade('production','  '),'skipped')
  assert.equal(grade('application','みず',{assisted:true}),'unverified')
  assert.equal(grade('application','みず',{gapMs:day-1}),'unverified')
  assert.equal(grade('application','みず',{gapMs:day,assisted:true}),'unverified')
  assert.equal(grade('application','みず',{gapMs:day}),'correct')
  assert.equal(grade('reading','liquid'),'unverified')
  assert.equal(grade('reading','watre'),'unverified')
  assert.equal(grade('listening','water',{played:false}),'unverified')
  assert.equal(grade('listening','water',{played:true}),'correct')
  assert.equal(judge(['Tシャツ','t-shirt'],'production','Ｔシャツ',{}),'correct')
  assert.equal(judge(['Tシャツ','t-shirt'],'production','ティーシャツ',{}),'correct')
  assert.equal(judge(['はい','yes'],'production','ええ',{}),'unverified')
  const attempt = {options:['water','tea']}
  assert.equal(grade('recognition','water',attempt),'correct')
  assert.equal(grade('recognition','tea',attempt),'incorrect')
  assert.equal(grade('recognition','other',attempt),'unverified')
})

test('eligibility is per sense across lessons and uses latest recorded contact, including previews', () => {
  const list = [synthetic,{...synthetic,lesson:2},{key:'other'}]
  const prior = {at:1000,key:'synthetic'}
  const now = day+1000
  assert.equal(available(list,lastContacts([],[]),now).length,0)
  assert.equal(available(list,lastContacts([prior],[]),now-1).length,0)
  assert.equal(available(list,lastContacts([prior],[]),now).length,2)
  assert.equal(available(list,lastContacts([prior],[],[{...prior,at:now}]),now).length,0)
  const event = record(synthetic,'application','みず',{gapMs:day},now)
  assert.equal(event.gapMs,day)
  assert.equal(event.skill,'context')
  assert.equal(event.ok,true)
  const times = lastContacts([prior],[event,prior])
  assert.equal(available(list,times,now).length,0)
  assert.equal(available(list,times,now-day).length,0)
  assert.equal(available(list,times,now+day).length,2)
})

test('timed manual input requires confirmation, exact recall, foreground use and elapsed time within limit', () => {
  const attempt = {unaided:true,ms:20000,limitMs:20000}
  const check = (props,input='みず') => record(synthetic,'verify',input,{...attempt,...props},55)
  const pass = check({})
  assert.equal(pass.ok,true)
  assert.equal(pass.skill,'production')
  assert.equal(pass.ms,20000)
  for (const props of [{unaided:false},{ms:20001},{ms:-1},{ms:NaN},{assisted:true}]) {
    const result = check(props)
    assert.equal(result.ok,null)
    assert.equal(result.verified,false)
  }
  assert.equal(check({},'みす').ok,null)
  assert.equal(check({},'').skipped,true)
})

test('saving preserves existing skill settings, rolls back failure and stores no answer text', async () => {
  const event = record(synthetic,'reading','synthetic private response',{},42)
  const prior = {goal:3,events:[{key:'other'}]}
  const data = {abilities:prior}
  await assert.rejects(append(data,async()=>{throw Error('full')},event))
  assert.equal(data.abilities,prior)
  await append(data,async()=>{},event)
  assert.equal(data.abilities.goal,3)
  assert.equal(data.abilities.events.length,2)
  assert.ok(!JSON.stringify(data).includes('synthetic private response'))
  assert.equal(prior.events.length,1)
})

test('audio credit waits for local completion and ignores late callbacks after cancellation', () => {
  let clip, completed = 0
  class Audio {
    constructor() {clip = this}
    play() {return Promise.resolve()}
    pause() {this.paused = true}
  }
  const {window:{unit:{listen}}} = fixture({Audio,nativeReadings:new Map([['みず','ja001']])})
  const stop = listen('みず',()=>{},()=>completed++)
  assert.equal(clip.src,'audio/ja001.mp3')
  assert.equal(completed,0)
  stop()
  clip.onended()
  assert.equal(completed,0)
  listen('みず',()=>{},()=>completed++)
  clip.onended()
  clip.onended()
  assert.equal(completed,1)
  listen('みず',()=>{},()=>completed++)
  clip.onerror()
  assert.equal(completed,1)
})
