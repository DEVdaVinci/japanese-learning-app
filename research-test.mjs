import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import test from 'node:test'
import vm from 'node:vm'

// Expose pure helpers inside the test realm only.
const source = readFileSync(new URL('./research.js',import.meta.url),'utf8')
const window = {}
vm.runInNewContext(source.replace('window.Research =',
  'window.logic = {available,assign,next,record,summarize,summary}; window.Research ='), {window})
const {capture} = window.Research
const {available,assign,next,record,summarize,summary} = window.logic
const hour = 3600000
const pool = available({},[])
const start = (hours = 24) => assign(pool.slice(0,8), hours, 100, () => 0.35)

test('capture is opt-in, synchronous and independent of appending the same batch', () => {
  const event = Object.freeze({kind:'spelling', at:120, word:['くぎ','nail'], ms:2100, ok:false, answer:'private'})
  const log = Object.freeze([event])
  const data = {sessions:Object.freeze([])}
  capture(data,[],log)
  assert.equal(data.research,undefined)
  data.research = {enabled:true,context:'Quiet',courseIndex:0}
  data.course = {events:[Object.freeze({verified:true,verdict:'correct',ms:490,plays:2,input:'private'})]}
  const before = structuredClone(data)
  capture(data,[],log)
  capture(data,log,log)
  capture(data,log,[])
  const actions = data.research.actions
  assert.equal(actions.length,2)
  assert.equal(actions[0].plays,2)
  assert.equal(actions[0].ok,true)
  assert.equal(actions[1].ok,false)
  assert.equal(actions[1].index,0)
  assert.equal(actions[1].context,'Quiet')
  assert.doesNotMatch(JSON.stringify(actions),/private|くぎ/)
  assert.deepEqual(data.course,before.course)
  data.research.enabled = false
  capture(data,log,[{kind:'retry'}])
  assert.equal(actions.length,2)
})

test('malformed consent in a restored notebook cannot enable activity capture', () => {
  for (const enabled of ['false', 'true', 1, [], {}]) {
    const data = {research:{enabled, courseIndex:0, actions:[]}, course:{events:[{ms:10}]}}
    capture(data,[],[{kind:'retry',ms:20}])
    assert.equal(data.research.actions.length,0)
  }
})

test('summary only includes selected aggregates, even with sensitive or unexpected local fields', () => {
  const trial = start()
  trial.items[0].note = 'PRIVATE'
  const data = {research:{actions:[
    {context:'Quiet',reflection:'Unsure',note:'PRIVATE'},
    {context:'PRIVATE',reflection:'PRIVATE'}
  ],trials:[trial]},course:{events:[{verified:true,verdict:'correct',input:'PRIVATE',ms:100}]}}
  const log = [{word:['PRIVATE'],ok:false,ms:1200,answer:'PRIVATE',at:123456789}]
  assert.equal(JSON.stringify(summary(data,log,[])),'{}')
  const preview = summary(data,log,['activity','context','reflection','experiment','note'])
  assert.equal(preview.activity.course.correct,1)
  assert.equal(preview.activity.vocabulary.recordedMs,1200)
  assert.equal(preview.context.Quiet,1)
  assert.equal(preview.reflection.Unsure,1)
  const json = JSON.stringify(preview)
  assert.doesNotMatch(json,/PRIVATE|123456789|くぎ|nail/)
  assert.deepEqual(Object.keys(summary(data,log,['reflection'])),['reflection'])
})

test('exclude lists, existing contacts, previews and previous trials including stopped assignments', () => {
  const trial = start()
  trial.stopped = true
  const data = {research:{trials:[trial]}, lists:[{words:[pool[8]]}],
    previews:[{key:JSON.stringify(pool[9])}],plans:{today:[pool[10]]}}
  const remaining = available(data,[{word:pool[11]}])
  assert.deepEqual(remaining,pool.slice(12))
})

test('exclude skill checks even after a list is removed and the meaning changes', () => {
  const key = JSON.stringify([pool[0][0], 'another gloss'])
  const data = {abilities:{events:[{key, at:80, verified:false, assisted:true}]}}
  assert.deepEqual(available(data,[]),pool.slice(1))
})

test('balanced random treatment within blocks, fixed before study and stable across reload', () => {
  const trial = start()
  const other = assign(pool.slice(0,8),24,100,() => .99)
  assert.notDeepEqual(trial.items,other.items)
  for (const offset of [0,4]) {
    const block = trial.items.slice(offset,offset+4)
    assert.equal(new Set(block.map(i => i.extra + '/' + i.review)).size,4)
  }
  assert.equal(new Set(trial.order).size,8)
  assert.equal(new Set(trial.testOrder).size,8)
  assert.equal(trial.reviewOrder.length,4)
  assert.ok(trial.reviewOrder.every(i => trial.items[i].review))
  assert.deepEqual(next(trial,100),next(structuredClone(trial),100))
  assert.throws(() => assign(pool.slice(0,3),24,100))
  assert.throws(() => assign([...pool.slice(0,3),pool[0]],24,100))
  assert.throws(() => assign(pool.slice(0,4),72,100))
})

for (const hours of [24,168]) {
  test('fixed windows at ' + hours + ' h protect assignment from missed reviews and stale prompts', () => {
    const t = start(hours)
    assert.equal(t.target,100 + hours*hour)
    assert.equal(next(t,t.start-1),null)
    assert.equal(next(t,t.learnEnd),null)
    assert.equal(next(t,t.reviewAt-1),null)
    const review = next(t,t.reviewAt)
    assert.equal(review.stage,'reviewAttempt')
    assert.throws(() => record(t,review,t.reviewEnd,100,'','Easy','forgot'))
    assert.equal(next(t,t.target-1),null)
    const check = next(t,t.target)
    assert.equal(check.stage,'test')
    assert.throws(() => record(t,check,t.end,100,'','Easy','forgot'))
    assert.equal(next(t,t.end),null)
    assert.ok(summarize(t).every(row => row.missing === 2 && !row.reviewed))
    t.stopped = true
    assert.equal(next(t,t.target),null)
  })
}

test('complete both practice doses, review, delayed recall, effort, refusal, missingness and cost', () => {
  const trial = start()
  for (let i = 0; i < 20; i++) {
    const p = next(trial,100)
    const model = i < 8
    assert.equal(p.stage,model ? 'model' : i < 16 ? 'practice' : 'extraPractice')
    record(trial,p,100,500,trial.items[p.id].ja,'Hard',model ? 'seen' : 'answer')
    assert.throws(() => record(trial,p,100,500,'','Hard','forgot'))
  }
  assert.equal(next(trial,100),null)
  for (let i = 0; i < 4; i++) {
    const p = next(trial,trial.reviewAt)
    record(trial,p,trial.reviewAt,1200,'','Unrated',i ? 'forgot' : 'refused')
  }
  assert.equal(next(trial,trial.reviewAt),null)
  for (const outcome of ['answer','answer','forgot','refused']) {
    const p = next(trial,trial.target)
    const answer = p.id === trial.testOrder[0] ? trial.items[p.id].ja : 'wrong'
    assert.throws(() => record(trial,p,trial.target,0,' ','Easy','answer'))
    record(trial,p,trial.target,2500,answer,'Easy',outcome)
  }
  const rows = summarize(trial)
  const total = field => rows.reduce((sum,row) => sum + row[field],0)
  assert.equal(total('practiceMs'),10000)
  assert.equal(total('reviewMs'),4800)
  assert.equal(total('testMs'),10000)
  assert.equal(total('hard'),12)
  assert.equal(total('completedPractice'),8)
  assert.equal(total('reviewed'),3)
  assert.equal(total('refusedReview'),1)
  assert.equal(total('refusedTest'),1)
  assert.equal(total('missing'),5)
  assert.equal(total('answered'),3)
  assert.equal(total('correct'),1)
  assert.doesNotMatch(JSON.stringify(trial),/wrong/)
})

test('outside study is flagged separately without changing the legacy log or delayed outcome', () => {
  const trial = start()
  const data = {research:{trials:[trial]}}
  const event = Object.freeze({at:200,word:pool[0],ok:true})
  capture(data,[],[event])
  assert.equal(trial.items[0].contacts,1)
  assert.equal(trial.items[0].test,undefined)
  assert.equal(data.research.actions,undefined)
})

test('previews and skill checks count once before each first response, regardless of recording settings', () => {
  const trial = start()
  const prompt = next(trial,trial.target)
  const item = trial.items[prompt.id]
  const key = JSON.stringify([item.ja,'alternate meaning'])
  const data = {research:{enabled:false,trials:[trial]},
    previews:[{at:trial.start - 1,key},{at:trial.start + 1,key}],
    abilities:{events:[{at:trial.reviewAt,key,assisted:true,verified:false}]}}
  const before = structuredClone(data)
  capture(data,[])
  capture(data,[])
  assert.equal(item.contacts,2)
  assert.deepEqual(data.abilities,before.abilities)
  assert.deepEqual(data.previews,before.previews)
  assert.equal(data.research.actions,undefined)
  assert.equal(summarize(trial).reduce((n,r) => n + r.outsideContacts,0),1)
  const first = record(trial,prompt,trial.target,500,'wrong','Easy','answer')
  data.previews.push({at:trial.target + 1,key})
  data.abilities.events.push({at:trial.target + 2,key,verified:true,verdict:'correct'})
  capture(data,[])
  assert.equal(item.contacts,2)
  assert.equal(item.test,first)
  assert.equal(item.test.correct,false)
  assert.equal(item.extra,before.research.trials[0].items[prompt.id].extra)
  assert.equal(item.review,before.research.trials[0].items[prompt.id].review)
})

// Small DOM fixture for the public dialog, including async saves and reopening.
test('modal stores settings, links a private reflection, previews only chosen fields and resumes a trial', async () => {
  class Element {
    constructor(tag) {
      this.tag = tag
      this.children = []
      this.style = {}
      this.selectedIndex = 0
    }
    setAttribute(key,value) { this[key] = value }
    append(child) { this.children.push(child); child.parent = this }
    replaceChildren() { this.children = [] }
    remove() { this.parent.children = this.parent.children.filter(e => e !== this) }
    showModal() { this.open = true }
    close() { this.open = false; this.onclose() }
    focus() {}
    click() { this.clicked = true }
    all(tag) {
      return this.children.flatMap(e => [...(e.tag === tag ? [e] : []), ...e.all(tag)])
    }
    querySelector(tag) { return this.all(tag)[0] }
  }
  const document = {body:new Element('body'), createElement: tag => new Element(tag)}
  const browser = {}
  let exported
  class Blob { constructor(parts, options) { exported = {text:parts.join(''),type:options.type} } }
  const URL = {createObjectURL: () => 'blob:synthetic', revokeObjectURL: () => {}}
  vm.runInNewContext(source,{document,window:browser,Blob,URL,setTimeout:() => {}})
  const data = {}
  const log = []
  let saved
  function save() {
    browser.Research.capture(data,log,[])
    saved = structuredClone(data)
    return Promise.resolve()
  }
  const open = () => browser.Research.open({data,log,save})
  let modal = open()
  const click = async text => {
    const button = modal.all('button').find(b => b.textContent.includes(text))
    assert.ok(button && !button.disabled, text)
    await button.onclick()
    assert.equal(modal.all('p').at(-1).textContent,'')
  }
  await click('Open activity')
  modal.querySelector('input').checked = true
  modal.querySelector('select').value = 'Quiet'
  await click('Save settings')
  assert.equal(saved.research.enabled,true)
  const event = {kind:'initial',ok:true,word:['PRIVATE','PRIVATE']}
  browser.Research.capture(data,log,[event])
  log.push(event)
  await click('Open activity')
  modal.querySelector('textarea').value = 'PRIVATE NOTE'
  await click('Save reflection')
  assert.equal(saved.research.actions[0].note,'PRIVATE NOTE')
  await click('Open private')
  assert.equal(modal.querySelector('pre').textContent,'{}')
  const context = modal.all('input')[1]
  context.checked = true
  context.onchange()
  const preview = modal.querySelector('pre').textContent
  assert.equal(JSON.parse(preview).context.Quiet,1)
  assert.doesNotMatch(preview,/PRIVATE/)
  await click('Download preview')
  assert.equal(exported.text,preview)
  assert.equal(exported.type,'application/json')
  await click('Back')
  await click('Open activity')
  modal.querySelector('input').checked = false
  await click('Save settings')
  browser.Research.capture(data,log,[{kind:'review',at:123,ms:100,word:['PRIVATE','PRIVATE']}])
  assert.equal(data.research.actions.length,1, 'withdrawal stops future annotation')
  assert.equal(data.research.actions[0].note,'PRIVATE NOTE', 'withdrawal preserves prior annotations')
  await click('Open private')
  assert.equal(modal.querySelector('pre').textContent,'{}')
  await click('Back')
  await click('Open vocabulary')
  for (const input of modal.all('input').slice(0,4)) {
    input.checked = true
    input.onchange()
  }
  await click('Start timed')
  await click('Studied')
  await click('Close')
  const trial = saved.research.trials[0]
  assert.equal(trial.items.filter(i => i.model).length,1)
  assert.deepEqual(Object.keys(saved),['research'])
  data.research = saved.research
  modal = open()
  await click('Open vocabulary')
  await click('View')
  await click('Continue now')
  await click('Decline')
  assert.equal(saved.research.trials[0].items.filter(i => i.model).length,2)
  await click('Close')
  assert.equal(document.body.children.length,0)
})
