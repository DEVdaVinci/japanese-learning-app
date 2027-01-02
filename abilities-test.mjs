import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'

const read = name => readFileSync(new URL(name,import.meta.url),'utf8')
const html = read('index.html')
const script = read('abilities.js')
const window = {}
const context = vm.createContext({window})
// Use the actual list identity, alias grading, kana checks, and practice index.
vm.runInContext(html.slice(html.indexOf('const escapeText='),html.indexOf('const genki =')),context)
vm.runInContext(script.replace('window.Abilities =',
  'window.logic = {profile,settings,summarize,gradeCheck,wordKey,contextFor,playPrompt}; window.Abilities ='),context)
const {profile,settings,summarize,gradeCheck,wordKey,contextFor,playPrompt} = window.logic
const tea = ['おちゃ','tea','green tea']
const water = ['みず','water']
const words = [tea,water]
const key = wordKey(tea)
const config = settings({})
const check = (skill,at,ok=true) => ({key,skill,at,ok,verified:true,played:true})
const prior = (kind,extra={}) => ({kind,word:tea,key,at:1,ms:200,ok:true,...extra})

test('practice and skill checks stay tied to one meaning and preserve the source log', () => {
  const log = [prior('meaning'),prior('spelling'),prior('review'),prior('choice')]
  const data = {abilities:{events:[check('context',2),check('listening',3)]}}
  const before = structuredClone({data,log})
  const {describe} = profile(data,log)
  const report = describe(tea)
  assert.equal(report.scores.reading.total,1)
  assert.equal(report.scores.production.right,2)
  assert.equal(report.scores.listening.total,1)
  assert.equal(report.scores.context.right,1)
  assert.equal(report.level,1)
  assert.equal(describe(['おちゃ','green tea']).history.length,0)
  assert.equal(describe(['おちゃ','tea','another gloss']).level,1)
  assert.deepEqual({data,log},before)
})

test('text fallback only demonstrates reading and playing a clip alone proves no skill', () => {
  const heard = prior('initial',{mode:'en',cue:'audio',plays:[{lang:'ja'}]})
  const report = summarize([heard,{...heard,readInstead:true},{...heard,plays:[]},
    {...heard,cue:'both'},prior('listening'),prior('corrective',{mode:'kana',cue:'copy'})],[],config)
  assert.equal(report.scores.reading.right,2)
  assert.equal(report.scores.listening.right,1)
  assert.equal(report.scores.production.total,0)
})

test('a neighbouring word, a choice or ambiguous playback cannot supply unaided credit', () => {
  const sound = prior('initial',{mode:'en',cue:'audio',plays:[{lang:'ja',word:wordKey(water)}]})
  const verified = {...sound,plays:[{lang:'ja',word:key}]}
  const report = summarize([sound,verified,prior('spelling',{choice:true}),prior('meaning',{answer:'  '})],
    [{...check('listening',2),played:'false'},{...check('production',3),mode:'choice'}],config)
  assert.equal(report.scores.listening.total,1)
  assert.equal(report.scores.listening.right,1)
  assert.equal(report.scores.production.total,0)
  assert.equal(report.scores.reading.total,0)
  assert.equal(report.history.filter(e => e.ok===null).length,5)
})

test('unverified, assisted, self-checked and skipped attempts have no effect on streaks', () => {
  const practice = [{assisted:true},{selfChecked:true},{verified:false},{verdict:'unverified'},
    {answer:''},{ok:undefined},{mode:'sayEn'}].map(props => prior('meaning',props))
  const direct = [{verified:false},{verified:undefined},{ok:null},{assisted:true},{verdict:'skipped'}]
    .map(props => ({...check('reading',3),...props}))
  const report = summarize(practice,[...direct,check('reading',2),check('listening',3),{...check('listening',4),played:false}],config)
  assert.equal(report.scores.reading.total,1)
  assert.equal(report.scores.listening.total,1)
  assert.equal(report.history.filter(e => e.ok===null).length,practice.length+direct.length+1)
})

test('custom thresholds recalculate old checks and only a checked miss breaks a streak', () => {
  const checks = ['reading','production','context','listening'].flatMap(id => [check(id,3),check(id,1)])
  const goal = settings({thresholds:[1,2,4],goal:2})
  assert.equal(summarize([],checks,config).level,1)
  assert.equal(summarize([],checks,goal).level,2)
  const report = summarize([prior('meaning',{at:2,ok:false})],checks,goal)
  assert.equal(report.scores.reading.streak,1)
  assert.equal(report.scores.context.streak,2)
  assert.equal(report.level,1)
  assert.equal(settings({thresholds:[1,1,2],goal:0}).goal,2)
  assert.deepEqual([...settings({thresholds:[3,2,1]}).thresholds],[1,3,5])
})

test('direct checks use study grading, require playback, and decline ambiguous aliases', () => {
  const grade = (skill,value,played=false) => gradeCheck(tea,words,skill,value,played)
  assert.equal(grade('reading',' Green tea ').verdict,'correct')
  assert.equal(grade('reading','water').verdict,'incorrect')
  assert.equal(grade('reading','an unknown gloss').verified,false)
  assert.equal(grade('production','おちゃ').verdict,'correct')
  assert.equal(grade('context','みず').verdict,'incorrect')
  assert.equal(grade('context','').verified,false)
  assert.equal(grade('listening','tea').verified,false)
  assert.equal(grade('listening','tea',true).verdict,'correct')
  const ambiguous = [tea,['まっちゃ','green tea']]
  assert.equal(gradeCheck(tea,ambiguous,'reading','green tea').verified,false)
})

test('sentence frames are scoped to a meaning and editable without mutating examples', () => {
  assert.match(contextFor({},water),/___/)
  assert.equal(contextFor({},['みず','unrelated']),undefined)
  const state = {frames:{[key]:'___ をどうぞ。'}}
  assert.equal(contextFor(state,tea),state.frames[key])
  assert.notEqual(contextFor({},tea),state.frames[key])
})

test('only the current completed audio prompt unlocks a listening score', () => {
  const clips = []
  context.stopAudio = () => {}
  context.nativeReadings = new Map([['みず','ja001']])
  context.Audio = class {
    constructor() { clips.push(this) }
    play() { return Promise.resolve() }
    pause() {}
  }
  let completed = 0
  const play = () => playPrompt('みず',() => {},() => completed++)
  const stop = play()
  stop()
  clips[0].onended()
  assert.equal(completed,0)
  play()
  clips[1].onerror()
  assert.equal(completed,0)
  play()
  clips[2].onended()
  assert.equal(completed,1)
})

test('an alternate meaning for an identical prompt does not reset the target streak', () => {
  const senses = [['はし','bridge'],['はし','chopsticks']]
  assert.equal(gradeCheck(senses[0],senses,'reading','chopsticks').verified,false)
  assert.equal(gradeCheck(senses[1],senses,'listening','bridge',true).verified,false)
  assert.equal(gradeCheck(senses[0],senses,'reading','bridge').verified,true)
})

test('the dialog submits once, restores failed saves and resumes from the host index', async () => {
  const fields = new Map()
  const area = {querySelector(selector) {
    if (!fields.has(selector)) fields.set(selector,{focus() {}})
    return fields.get(selector)
  }}
  const alert = {}
  const modal = {
    setAttribute() {},
    querySelector: selector => selector === 'article' ? area : alert,
    showModal() { this.open = true },
    close() { this.open = false; this.onclose() },
    remove() {}
  }
  context.document = {createElement:() => modal,querySelector:() => null,body:{append() {}}}
  const data = {selected:0,lists:[{name:'Demo <test>',words:[water]}]}
  const log = []
  context.log = log
  let lookedUp = false
  context.historyIndex = {lookup(id) {
    assert.equal(id,wordKey(water))
    lookedUp = true
    return {events:[prior('meaning',{key:id,word:water})]}
  }}
  let saves = 0
  const save = async () => {
    saves++
    if (saves===1) throw Error('Simulated storage failure')
  }
  const dialog = window.Abilities.open({data,log,save})
  assert.ok(lookedUp)
  assert.match(area.innerHTML,/&lt;test&gt;/)
  const click = skillAction => dialog.onclick({target:{closest:() => ({dataset:{skillAction}})}})
  click('start/reading')
  area.querySelector('input').value = 'water'
  const submit = () => area.querySelector('form').onsubmit({preventDefault() {}})
  submit()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(data.abilities,undefined)
  assert.ok(alert.textContent)
  submit()
  submit()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(saves,2)
  assert.equal(data.abilities.events.length,1)
  assert.equal(data.abilities.events[0].ok,true)
  assert.equal(profile(data,log).describe(water).scores.reading.streak,2)
  click('back')
  click('word/0')
  assert.match(area.innerHTML,/みず/)
  click('close')
  assert.equal(modal.open,false)
})
