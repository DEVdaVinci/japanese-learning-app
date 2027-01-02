// node handoff-test.mjs. Set CHROME and PLAYWRIGHT_CORE for isolated browser tests.
import test from 'node:test'
import assert from 'node:assert/strict'
import {webcrypto} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import vm from 'node:vm'

const source = readFileSync(new URL('./handoff.js', import.meta.url), 'utf8')
const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8')
const window = {crypto: webcrypto}
vm.runInNewContext(source.replace('Object.freeze({open, checkpoint})',
  '({checkpoint, select, compare, resolve, merge, reindexResearch, importKey, encode, random, seal, unseal, validate, publish, removeOwnCopies})'),
  {window, TextEncoder, TextDecoder, atob, btoa, structuredClone})
const {checkpoint, select, compare, merge, importKey, encode, random, seal, unseal, validate, publish} = window.Handoff
const json = value => JSON.parse(JSON.stringify(value))
const code = encode(random(32)), key = await importKey(code)
const at = 1700000000000
const word = ['ねこ','cat']
const contact = {word, key: JSON.stringify(word), at, kind:'review', ms:120, session:at - 100,
  ok:true, method:'Adaptive', answer:'local only', guesses:[{text:'local only'}]}
const event = {key:'hira/0/1', skill:'kana reading', at, verified:true, verdict:'correct', due:at+86400000,
  interval:1, input:'local only', note:'local only'}
const fixture = {course:{completed:['hira/0'], events:[event], settings:{threshold:85}}, research:{consent:true}}
const all = ['completed','attempts','practice']
const rows = select(fixture, [contact], all)

test('no consent means no checkpoint or transfer, categories use only explicitly permitted fields', () => {
  assert.equal(checkpoint({}), undefined)
  assert.deepEqual(json(select(fixture, [contact], [])), {})
  assert.deepEqual(json(select(fixture, [contact], ['completed'])), {completed:['hira/0']})
  assert.deepEqual(json(select(fixture, [{...contact, word:[...word,'local only']}], all)), json(rows))
  assert.doesNotMatch(JSON.stringify(rows), /local only|consent|settings|guesses/)
  const {receive} = compare({completed:[]}, [rows])
  assert.deepEqual(json(receive), {completed:['hira/0'], attempts:[], practice:[]})
})

test('real AES-GCM round trip, fresh IV, wrong key, corruption, truncation and backup rejection', async () => {
  const file = await seal(rows, key)
  assert.notEqual(file, await seal(rows, key))
  assert.doesNotMatch(file, /hira|ねこ|local only/)
  assert.deepEqual(json(await unseal(file, key)), json(rows))
  await assert.rejects(importKey('weak'))
  await assert.rejects(unseal(file, await importKey(encode(random(32)))), /Wrong pairing/)
  const change = (s,i) => s.slice(0,i) + (s[i] === 'Z' ? 'A' : 'Z') + s.slice(i+1)
  for (const bad of [file.slice(0,-4), change(file,16), change(file,40), file.replace('-1.', '-2.'),
    '{"format":"jla-study","version":1}',file+'.']) await assert.rejects(unseal(bad, key))
})

test('inbound schema rejects unsupported categories, extra fields and unsafe UI values', () => {
  for (const bad of [{research:{}}, {settings:{capture:true}}, {handoffProfile:'peer'},
    JSON.parse('{"__proto__":[]}'), {completed:['<script>']},
    {attempts:[event]}, {attempts:[{...rows.attempts[0], verified:false}]},
    {practice:[{...rows.practice[0], kind:'constructor'}]}, {practice:[{...rows.practice[0], answer:'extra'}]},
    {practice:[{...rows.practice[0], word:[...word,'extra']}]}, {practice:[{...rows.practice[0], ms:-1}]}])
    assert.throws(() => validate(bad), /Invalid/)
})

// Exercise the actual study controller and grader, including the event metadata
// they add. Only the question bank and surrounding shell are synthetic.
async function grade(questions, transcript = false) {
  const data = {}
  const context = vm.createContext({
    data, ready:true, busy:false, screen:'course', day:86400000,
    Course:[{id:'sample',title:'Synthetic',units:[{title:'Sounds',questions}]}],
    Kana:{charts:[]}, escapeText:String, marker:String, option:() => '', shuffled:values => values.slice(),
    app:{addEventListener() {}}, document:{getElementById:() => null}, save:async () => {}, render:() => {}
  })
  context.window = context
  for (const script of ['grading.js','study.js']) {
    const js = readFileSync(new URL(script, import.meta.url),'utf8')
    vm.runInContext(js.replace('window.Study={','window.Study={route,'),context)
  }
  context.Study.resume()
  const click = context.Study.route
  await click('unit/0/0')
  await click('start')
  if (transcript) await click('showText')
  const session = data.course.session
  const options = session.alternatives || session.queue[0].choices
  await click('answer/'+options.indexOf(session.queue[0].answers[0]))
  return data.course.events[0]
}

test('transcript reading, kana recognition and test-out results retain distinct evidence after encrypted replay', async () => {
  const listening = {skill:'listening',prompt:'Choose the animal you hear.',audio:'ねこ',
    answers:['cat'],choices:['cat','dog'],complete:true,feedback:'Private feedback.'}
  const spell = (sound,kana) => ({skill:'kana spelling',prompt:'Spell '+sound,
    answers:[kana],complete:true,feedback:'Private feedback.',forceChoice:true})
  const reading = await grade([listening],true)
  const recognition = await grade([spell('a','あ'),spell('i','い')])
  const check = await grade([{skill:'grammar',formId:'v1/sample/0/0',prompt:'Private check.',
    answers:['に'],choices:['に','は'],complete:true,feedback:'Private feedback.'}])
  assert.equal(check.freshForm,true)
  const legacy = {...event,key:'hira/0/1/alternate',assisted:true,choice:true}
  const outbound = select({course:{events:[reading,recognition,check,legacy]}},[],['attempts'])
  assert.doesNotMatch(JSON.stringify(outbound),/input|prompt|reference|Private|freshForm|source|audio|feedback|ねこ/)
  const packet = await unseal(await seal(outbound,key),key)
  const target = structuredClone(fixture)
  merge(target,[],compare(select(target,[],all),[packet,packet]).receive)
  const events = target.course.events
  const read = events.find(e => e.key === 'sample/0/0/reading')
  assert.equal(read.skill,'reading')
  assert.equal(read.assisted,true)
  assert.equal(read.transfer,false)
  const choice = events.find(e => e.key === 'sample/0/0/recognition')
  assert.equal(choice.skill,'recognition')
  assert.equal(choice.choice,true)
  assert.equal(events.some(e => ['listening','kana spelling'].includes(e.skill)),false)
  assert.equal(events.filter(e => e.formId === check.formId).length,1)
  assert.equal(events.find(e => e.key === legacy.key).assisted,true)
  const replay = compare(select(target,[],all),[packet])
  assert.equal(replay.receive.attempts.length + replay.conflicts,0)
  for (const suffix of ['/', '/read', '/Recognition', '/reading/recognition', '/alternate/reading',
    '/recognition/', '/reading ', '/reading\n', '/other']) {
    const malformed = {...read,key:'sample/0/0'+suffix}
    assert.throws(() => select({course:{events:[malformed]}},[],['attempts']), /Invalid/)
    assert.throws(() => validate({attempts:[{...packet.attempts[0],key:malformed.key}]}), /Invalid/)
  }
  const [text,recognize,form] = packet.attempts
  for (const row of [{...text,skill:'listening'}, {...text,assisted:false}, {...text,transfer:true},
    {...recognize,choice:false}, {...recognize,skill:'kana spelling'}, {...form,formId:'v1/sample/0/1'},
    {...form,formId:'private'}, {...form,freshForm:true}]) assert.throws(() => validate({attempts:[row]}), /Invalid/)
})

test('selective handoff keeps listening grades but cannot attest to playback or export playback details', () => {
  const heard = {...event,skill:'listening',source:'recording',plays:2,assisted:false,
    playbackId:'private clip',prompt:'private prompt',reference:['private reference']}
  const packet = select({course:{events:[heard]}},[],['attempts'])
  assert.doesNotMatch(JSON.stringify(packet), /private|input|source|plays|prompt|reference|playbackId/)
  const local = {course:{completed:[],events:[]}}
  const review = compare({attempts:[]},[validate(packet)])
  merge(local,[],review.receive)
  const [stored] = local.course.events
  assert.equal(stored.source,'handoff')
  assert.equal(stored.plays,undefined)
  assert.equal(stored.verified,true)
  assert.equal(stored.skill,'listening')
  assert.deepEqual(json(select(local,[],['attempts'])),json(packet))
})

test('independent branches converge, retained timestamps and duplicate contacts survive replay', () => {
  const older = {...contact, at:at-1}
  const other = select({course:{events:[],completed:['kata/0']}}, [older,older], all)
  const {send, receive, conflicts} = compare(rows, [other, other])
  assert.equal(conflicts, 0)
  assert.deepEqual(json(send), json(rows))
  const local = structuredClone(fixture)
  const log = merge(local, [contact], receive)
  assert.deepEqual(Array.from(log,e=>e.at), [at-1,at-1,at])
  assert.equal(log[2].answer, 'local only')
  assert.deepEqual(local.course.completed, ['hira/0','kata/0'])
  assert.deepEqual(local.course.settings, fixture.course.settings)
  const replay = compare(select(local, log, all), [other,send])
  assert.deepEqual(json(replay), {send:{}, receive:{completed:[],attempts:[],practice:[]}, conflicts:0})
})

test('section membership survives duplicate IDs and repeated files without duplicating contacts or losing legitimate repeats', () => {
  const local = {course:{completed:[],events:[]}}
  const repeated = validate({completed:['hira/0','hira/0'],practice:[rows.practice[0],rows.practice[0]]})
  const single = validate({completed:['hira/0'],practice:repeated.practice})
  const {receive,conflicts} = compare(select(local,[],all),[repeated,single,repeated])
  assert.equal(conflicts,0)
  const log = merge(local,[],receive)
  assert.deepEqual(local.course.completed,['hira/0'])
  assert.equal(log.length,2)
  const again = compare(select(local,log,all),[single,repeated])
  assert.equal(again.conflicts,0)
  assert.deepEqual(json(again.send),{})
  assert.deepEqual(json(again.receive),{completed:[],attempts:[],practice:[]})
})

test('conflicting variants are kept, never picked by clock or file order, additions still flow', () => {
  const rival = json(rows)
  rival.attempts[0].verdict = 'incorrect'
  rival.practice[0].ok = false
  rival.completed.push('kata/1')
  const {receive, send, conflicts} = compare(rows, [rival])
  assert.equal(conflicts, 2)
  assert.deepEqual(json(receive), {completed:['kata/1'], attempts:[], practice:[]})
  assert.equal(send.attempts[0].verdict, 'correct')
  assert.deepEqual(json(compare(rows, [rival,send]).send), {})
  const empty = {completed:[],attempts:[],practice:[]}
  const third = compare(empty, [rival,send])
  assert.deepEqual(json(third), json(compare(empty, [send,rival])))
  assert.equal(third.conflicts, 2)
  assert.equal(third.receive.practice.length + third.receive.attempts.length, 0)
})

test('choose each variant independently, preserve complete groups, replay, then restore local details', () => {
  const local = structuredClone(fixture)
  const history = new Map()
  const source = {local,history}
  const log = [contact, {...contact,answer:'second'}]
  const incoming = json(rows)
  incoming.attempts[0].verdict = 'incorrect'
  incoming.practice[0].ok = false
  const packet = validate(incoming)
  const {choices,receive} = compare(select(local,log,all), [packet,packet], source)
  assert.equal(choices.length, 2)
  const decisions = choices.map(group => ({...group,choice:group.k === 'practice' ? group.variants[0] : null}))
  const next = window.Handoff.resolve(local, log, history, decisions, receive)
  assert.deepEqual(local.course.events, [event])
  assert.deepEqual(local.course.settings, fixture.course.settings)
  assert.equal(next.length,1)
  assert.equal(next[0].ok,false)
  const active = select(local,next,all)
  const replay = compare(active, [packet,select(fixture,log,all),packet], source)
  assert.equal(replay.conflicts,0)
  assert.deepEqual(json(replay.receive),{completed:[],attempts:[],practice:[]})
  assert.doesNotMatch(JSON.stringify(active), /second|local only|consent|settings/)
  const contactGroup = choices[1]
  const saved = history.get(contactGroup.id).others[0]
  const restored = window.Handoff.resolve(local,next,history,
    [{...contactGroup,current:active.practice,variants:[saved],choice:saved,saved:true}],receive)
  assert.deepEqual(json(restored),log)
  assert.equal(compare(select(local,restored,all), [packet], source).conflicts,0)
  const course = choices[0]
  const switchToSaved = current => {
    const stored = history.get(course.id).others[0]
    window.Handoff.resolve(local,restored,history,
      [{...course,current,variants:[stored],choice:stored,saved:true}],receive)
  }
  switchToSaved(active.attempts)
  assert.equal(local.course.events[0].verdict,'incorrect')
  switchToSaved(select(local,restored,all).attempts)
  assert.deepEqual(json(local.course.events), [event])
  assert.deepEqual(local.research,fixture.research)
})

test('rolling back the same profile and deciding a new conflict keeps every earlier alternative', () => {
  const local = structuredClone(fixture)
  const source = {local,history:new Map()}
  const group = () => select(local,[],['attempts'])
  function decide(ms, adopt) {
    const packet = validate({attempts:[{...rows.attempts[0], ms}]})
    const {choices,receive} = compare(group(),[packet,packet],source)
    assert.equal(choices.length,1)
    const choice = adopt ? choices[0].variants[0] : null
    window.Handoff.resolve(local,[],source.history,[{...choices[0],choice}],receive)
    return packet
  }
  const second = decide(20,false)
  const backup = structuredClone(local.course.events)
  const third = decide(30,true)
  const fourth = decide(40,false)
  local.course.events = backup
  const fifth = decide(50,true)
  const [id,archive] = [...source.history][0]
  assert.deepEqual(json(archive.others.map(g => g[0].ms ?? 0)).sort((a,b) => a-b),[0,20,30,40])
  assert.equal(compare(group(),[rows,second,third,fourth,fifth],source).conflicts,0)
  for (const ms of [20,30,40,0]) {
    const variants = source.history.get(id).others
    const choice = variants.find(g => (g[0].ms ?? 0) === ms)
    window.Handoff.resolve(local,[],source.history,
      [{id,k:'attempts',current:group().attempts,variants,choice,saved:true}],{completed:[],attempts:[],practice:[]})
    assert.equal(group().attempts[0].ms,ms)
    assert.equal(source.history.get(id).others.length,4)
    assert.doesNotMatch(JSON.stringify(group()),/local only|consent|settings/)
  }
  assert.deepEqual(json(local.course.events),[event])
})

test('restoring a repeated contact group preserves the interleaved log and private details after reload', () => {
  const local = structuredClone(fixture)
  const source = {local,history:new Map()}
  const log = [contact,{...contact,word:['いぬ','dog'],answer:'another word'},{...contact,answer:'repeat'}]
  const peer = validate({practice:[{...rows.practice[0],ok:false}]})
  const {choices,receive} = compare(select(local,log,all),[peer],source)
  const group = choices[0]
  const next = window.Handoff.resolve(local,log,source.history,[{...group,choice:group.variants[0]}],receive)
  assert.equal(next.length,2)
  const archive = structuredClone(source.history)
  const saved = archive.get(group.id).others[0]
  const current = select(local,next,all).practice.slice(0,1)
  const restored = window.Handoff.resolve(local,next,archive,[{...group,current,variants:[saved],choice:saved,saved:true}],receive)
  assert.deepEqual(json(restored),log)
  assert.equal(compare(select(local,restored,all),[peer,peer],{local,history:archive}).conflicts,0)
  assert.doesNotMatch(JSON.stringify(select(local,restored,all)),/another word|repeat|local only/)
})

test('third device can select an entire branch, trial word additions and replacements are skipped', () => {
  const local = structuredClone(fixture)
  const source = {local,history:new Map()}
  const rival = json(rows)
  rival.practice[0].ok = false
  const packet = validate(rival)
  const {choices,receive} = compare({practice:[]},[rows,packet],source)
  const choice = choices[0].variants.find(v => v[0].ok === false)
  const resolved = window.Handoff.resolve(local,[],source.history,[{...choices[0],choice}],receive)
  const next = merge(local,resolved,receive)
  assert.equal(next[0].ok,false)
  assert.equal(compare(select(local,next,['practice']),[packet,rows],source).conflicts,0)
  local.sessions = [{trial:{items:[{key:contact.key}]}}]
  const trial = compare(rows,[rival,{practice:[{...rows.practice[0],at:at+500}]}],source)
  assert.equal(trial.protectedCount,2)
  assert.equal(trial.choices.length+trial.receive.practice.length,0)
  const older = {...contact,at:at-200}
  const added = {...rows.practice[0],word:['犬','dog'],at:at-100}
  const preserved = merge(local,[contact,older],{completed:[],attempts:[],practice:[added]})
  assert.deepEqual(json(preserved.filter(e => e.key === contact.key)),[contact,older])
})

for (const enabled of [true, false]) {
  test('private reflections follow local actions through insertions and conflicts, recording ' +
    (enabled ? 'on' : 'off'), () => {
    const {resolve, reindexResearch} = window.Handoff
    const local = structuredClone(fixture)
    const research = local.research = {enabled, context:'Quiet', courseIndex:1, batchEnd:2, actions:[
      {index:0,course:true,note:'course reflection'}, {index:0,note:'first contact'}, {index:1,note:'second contact'}
    ]}
    const original = local.course.events
    const log = [contact, {...contact,answer:'second contact'}]
    const prior = {...rows.attempts[0],at:at-10,skill:'writing'}
    const later = {...rows.attempts[0],at:at+10,skill:'reading'}
    const practice = {...rows.practice[0],word:['犬','dog'],at:at-5}
    const next = merge(local,log,{completed:[],attempts:[later,prior],practice:[practice]})
    reindexResearch(research,original,local.course.events,true)
    reindexResearch(research,log,next,false)
    assert.deepEqual(research.actions.map(a => a.index),[1,1,2])
    assert.equal(research.courseIndex,3)
    assert.equal(research.batchEnd,3)
    const source = {local,history:new Map()}
    const packet = validate({attempts:[{...rows.attempts[0],verdict:'incorrect'}],
      practice:[{...rows.practice[0],ok:false}]})
    const current = select(local,next,all)
    const {choices,receive} = compare(current,[packet],source)
    const decisions = choices.map(group => ({...group,choice:group.variants[0]}))
    const previous = local.course.events
    const replaced = resolve(local,next,source.history,decisions,receive)
    reindexResearch(research,previous,local.course.events,true)
    reindexResearch(research,next,replaced,false)
    assert.equal(research.actions.length,3)
    assert(research.actions.every(a => a.orphaned === true))
    assert.equal(research.batchEnd,2)
    assert.equal(research.enabled,enabled)
    assert.doesNotMatch(JSON.stringify(select(local,replaced,all)), /reflection|contact|Quiet|orphaned/)
    const after = structuredClone(research)
    assert.equal(compare(select(local,replaced,all),[packet],source).conflicts,0)
    reindexResearch(research,replaced,replaced,false)
    assert.deepEqual(research,after)
  })
}

test('refuses to open a writer for an existing filename', async () => {
  await assert.rejects(publish({getFileHandle:async () => ({})}, 'unused'), /already exists/)
})

test('stop cleanup skips changed and replaced files and reports failed removals', async () => {
  const files = new Map()
  const fake = name => ({
    name, text:'',
    isSameEntry:async other => files.get(name) === other && other === original.get(name),
    async getFile() { return {size:this.text.length, text:async () => this.text} },
    async createWritable() { return {write:async text => {this.text = text}, close:async () => {}} }
  })
  const original = new Map()
  const folder = {
    async getFileHandle(name, opts) {
      if (opts?.create) {
        files.set(name, fake(name))
        original.set(name, files.get(name))
      }
      if (!files.has(name)) throw Object.assign(Error('missing'), {name:'NotFoundError'})
      return files.get(name)
    },
    async removeEntry(name) {
      if (name === denied.handle.name) throw Error('permission revoked')
      files.delete(name)
    }
  }
  const publishOne = async () => publish(folder, await seal(rows, key))
  const changed = await publishOne(), replaced = await publishOne(), denied = await publishOne()
  const removable = await publishOne(), peer = await publishOne()
  changed.handle.text = 'different'
  files.set(replaced.handle.name, {...replaced.handle})
  assert.equal(await window.Handoff.removeOwnCopies(folder, [changed,replaced,denied,removable]), 1)
  for (const item of [changed,replaced,denied,peer]) assert(files.has(item.handle.name))
  assert(!files.has(removable.handle.name))
})

test('offline Chrome: manual Android fallback, transaction races, real directory writes and automatic saves',
  {skip:!process.env.CHROME && 'Set CHROME and PLAYWRIGHT_CORE'}, async t => {
    const {chromium} = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core')
    const browser = await chromium.launch({headless:true, executablePath:process.env.CHROME})
    t.after(() => browser.close())
    const context = await browser.newContext({viewport:{width:360,height:740},serviceWorkers:'block'})
    const errors = []
    const url = 'https://handoff.invalid/'
    await context.route('**/*', route => route.request().url() === url ?
      route.fulfill({contentType:'text/html; charset=utf-8',body:html.replace(/<script src=.*?<\/script>/g,'')}) :
      route.abort())
    const page = await context.newPage()
    page.on('pageerror',e => errors.push(e.message))
    page.setDefaultTimeout(7000)
    await page.addInitScript({content:source})
    await page.addInitScript({content:readFileSync(new URL('./research.js', import.meta.url), 'utf8')})
    await page.goto(url)
    await page.waitForFunction(() => ready)
    await page.evaluate(async () => {
      window.realPickerSupported = typeof window.showDirectoryPicker === 'function'
      window.showDirectoryPicker = undefined
      data.course = {events:[], completed:[], ratings:{}, overrides:[], settings:{threshold:85}}
      data.research = {enabled:true, courseIndex:0, actions:[], trials:[]}
      await save()
      db.transaction('state','readwrite').objectStore('state').put('sentinel','recovery.saved')
    })
    const open = () => page.evaluate(() => Handoff.open({data,log,save,db}))
    const panel = page.locator('#jla-handoff')
    const button = name => panel.locator('[data-hf="'+name+'"]')
    const click = name => button(name).click()
    const text = pattern => panel.getByText(pattern).first().waitFor()
    const setup = async () => {
      await open()
      assert.equal(await panel.locator('input:checked').count(), 0)
      for (const name of all) await panel.locator('input[value="'+name+'"]').check()
      await panel.locator('#hf-key').fill(code)
    }
    const close = async () => {
      await click('close')
      await panel.waitFor({state:'detached'})
    }
    const upload = async file => {
      await panel.locator('input[type=file]').setInputFiles({
        name:'test.jla', mimeType:'application/octet-stream', buffer:Buffer.from(file)})
      await text('Review additions')
    }
    const stored = () => page.evaluate(() => new Promise(resolve => {
      const tx = db.transaction(['state','practice'])
      const local = tx.objectStore('state').get('local')
      const backup = tx.objectStore('state').get('recovery.saved')
      const events = tx.objectStore('practice').getAll()
      tx.oncomplete = () => resolve({local:local.result, backup:backup.result, log:events.result})
    }))
    await setup()
    assert.equal(await button('start').count(), 0)
    assert(await panel.evaluate(d => d.scrollWidth <= d.clientWidth + 1))
    const file = await seal(rows,key)
    await upload(file)
    await page.evaluate(() => save())
    const before = await stored()
    await click('add')
    await text(/Study data changed/)
    assert.deepEqual(await stored(), before)
    await upload(file)
    await page.evaluate(() => {
      const original = IDBObjectStore.prototype.put
      IDBObjectStore.prototype.put = function (value, key) {
        const request = original.call(this,value,key)
        if (key === 'local') {
          IDBObjectStore.prototype.put = original
          request.onsuccess = () => this.transaction.abort()
        }
        return request
      }
    })
    await click('add')
    await text(/interrupted/)
    assert.deepEqual(await stored(), before)
    await click('add')
    await text(/3 added here/)
    const after = await stored()
    assert.equal(after.local.revision, before.local.revision + 1)
    assert.equal(after.backup, 'sentinel')
    assert.equal(after.log.length,1)
    assert.deepEqual(after.local.research, {enabled:true,courseIndex:1,batchEnd:1,actions:[],trials:[]})
    await page.evaluate(() => Research.capture(data,log))
    assert.deepEqual(await page.evaluate(() => data.research),after.local.research)
    assert.equal(await page.evaluate(() => historyIndex.lookup(log[0].key).events.length),1)
    await click('export')
    await text('Encrypted copy ready')
    const exported = await panel.locator('#hf-result textarea').inputValue()
    assert.deepEqual(json(await unseal(exported,key)), json(rows))
    await panel.locator('summary').click()
    await panel.locator('#hf-setup textarea').fill(exported)
    await click('paste')
    await text(/Nothing to add/)
    const rival = json(rows)
    rival.attempts[0].verdict = 'incorrect'
    rival.practice[0].ok = false
    const variant = await seal(rival,key)
    const menus = panel.locator('#hf-choices select')
    await upload(variant)
    assert.equal(await menus.count(),2)
    await click('add')
    await text(/No changes selected/)
    assert.deepEqual(await stored(),after)
    await menus.nth(0).selectOption('here')
    await menus.nth(1).selectOption('0')
    await click('add')
    await text(/Choices saved here/)
    const chosen = await stored()
    assert.equal(chosen.local.course.events[0].verdict,'correct')
    assert.equal(chosen.log[0].ok,false)
    assert.equal(chosen.backup,'sentinel')
    assert.equal(await page.evaluate(() => historyIndex.lookup(log[0].key).events[0].ok),false)
    await upload(file)
    await text(/Nothing to add/)
    await upload(variant)
    await text(/Nothing to add/)
    assert.deepEqual(await stored(),chosen)
    await click('history')
    // The launcher also mentions saved alternatives. Wait for the actual
    // review heading after the read-only IndexedDB lookup completes.
    await panel.getByRole('heading',{name:'Saved alternatives',exact:true}).waitFor()
    assert.equal(await menus.count(),2)
    await menus.nth(1).selectOption('0')
    await click('add')
    await text(/Choices saved here/)
    assert.deepEqual((await stored()).log, after.log)
    assert.equal(await page.evaluate(() => historyIndex.lookup(log[0].key).events[0].ok),true)
    await close()
    // Only substitute the native picker. The handle, files, permissions, crypto
    // and transactions are Chromium's real origin-private filesystem and IndexedDB.
    await page.evaluate(async () => {
      window.folder = await navigator.storage.getDirectory()
      window.showDirectoryPicker = async () => folder
    })
    t.diagnostic('Native folder picker exposed: '+await page.evaluate(() => realPickerSupported))
    await setup()
    await panel.locator('#hf-receive').check()
    await click('start')
    await text(/3 saved to folder/)
    await close()
    await page.evaluate(async () => {
      data.course.completed.push('kata/2')
      await save()
      Handoff.checkpoint({data,log,save,db})
    })
    const files = () => page.evaluate(async () => {
      const result = []
      for await (const handle of folder.values()) result.push(await (await handle.getFile()).text())
      return result
    })
    await page.locator('#jla-handoff-status').filter({hasText:/1 saved to folder/}).waitFor()
    const copies = await files()
    assert.equal(copies.length, 2)
    const decoded = await Promise.all(copies.map(copy=>unseal(copy,key)))
    assert(decoded.some(copy=>copy.completed.includes('kata/2')))
    const incoming = await seal({completed:['kata/3'],
      attempts:[{...rows.attempts[0], verdict:'incorrect', ms:999}],
      practice:[{...rows.practice[0], at:at-1000}]},key)
    await page.evaluate(async payload => {
      const file = await folder.getFileHandle('jla-progress-peer.jla',{create:true})
      const stream = await file.createWritable()
      await stream.write(payload)
      await stream.close()
      Handoff.checkpoint({data,log,save,db})
    },incoming)
    await page.waitForFunction(() => data.course.completed.includes('kata/3'))
    const merged = await stored()
    assert.equal(merged.local.course.events.length,1)
    assert.equal(merged.local.course.events[0].verdict,'correct')
    assert.deepEqual(merged.log.map(e => e.at), [at-1000,at])
    assert.equal(await page.evaluate(() => historyIndex.lookup(log[0].key).events.length),2)
    await open()
    await click('check')
    await text(/0 added here.*1 conflict/)
    await click('folder')
    await text('Review additions')
    assert.equal(await menus.count(),1)
    await menus.first().selectOption('here')
    await click('add')
    await text(/Choices saved here/)
    await click('check')
    await text(/Folder checked. 0 added here\.$/)
    const decided = await stored()
    assert.deepEqual(decided.local.course.events,merged.local.course.events)
    assert.deepEqual(decided.log,merged.log)
    assert.equal((await files()).length, 3)
    let warning
    page.once('dialog', async dialog => {
      warning = dialog.message()
      await dialog.dismiss()
    })
    await click('stop')
    await text(/Automatic transfer stopped.*Files kept/)
    assert.match(warning,/Cancel to keep/)
    assert.equal((await files()).length, 3)
    await close()
    // A later connection must not silently resurrect deleted progress.
    // Use an isolated origin-private folder. Existing peer files are outside
    // the new connection's deletion scope even when progress overlaps.
    const older = await seal({completed:['kata/9']}, key)
    await page.evaluate(async payload => {
      folder = await folder.getDirectoryHandle('new-connection', {create:true})
      const handle = await folder.getFileHandle('jla-progress-old.jla', {create:true})
      const stream = await handle.createWritable()
      await stream.write(payload)
      await stream.close()
    }, older)
    await setup()
    assert.equal(await panel.locator('#hf-receive').isChecked(),false)
    await click('start')
    await text(/Automatic additions off.*1 available/)
    assert.deepEqual(await stored(), decided)
    assert.equal((await files()).length,2)
    page.once('dialog', dialog => dialog.accept())
    await click('stop')
    await text(/Automatic transfer stopped.*1 of 1 files removed/)
    assert.deepEqual(await files(),[older])
    assert.deepEqual(await stored(), decided)
    await close()
    await setup()
    await upload(await seal({completed:['kata/4']},key))
    await page.evaluate(() => { data.research.enabled = false })
    await click('add')
    await text(/Study data changed/)
    assert.deepEqual(await stored(),decided)
    assert.equal(await page.evaluate(() => data.research.enabled),false)
    await page.evaluate(() => { data.research.enabled = true })
    await upload(await seal({completed:['kata/4']},key))
    await page.evaluate(() => data.course.completed.push('unsaved/1'))
    await click('add')
    await text(/Study data changed/)
    assert.deepEqual(await stored(),decided)
    assert(await page.evaluate(() => data.course.completed.includes('unsaved/1')))
    await close()
    // Profile replacement can switch to a backup from another device.
    // Its first conflict must not erase saved details needed after rollback.
    await page.evaluate(async () => {
      data.course.completed.pop()
      delete data.handoffProfile
      await save()
    })
    await setup()
    await click('history')
    await panel.getByRole('heading',{name:'Saved alternatives',exact:true}).waitFor()
    assert.equal(await menus.count(),0)
    await upload(variant)
    await menus.first().selectOption('here')
    await click('add')
    await text(/Choices saved here/)
    const otherProfile = (await stored()).local.handoffProfile
    assert.notEqual(otherProfile,decided.local.handoffProfile)
    await close()
    await page.evaluate(async prior => {
      data.handoffProfile = prior
      await save()
    },decided.local.handoffProfile)
    await setup()
    await click('history')
    await panel.getByRole('heading',{name:'Saved alternatives',exact:true}).waitFor()
    assert.equal(await menus.count(),2)
    // An earlier backup of this same profile can restore a prior active
    // result without undoing the on-device alternative archive.
    await menus.first().selectOption('0')
    await click('add')
    await text(/Choices saved here/)
    const displaced = (await stored()).local.course.events[0]
    await close()
    await page.evaluate(async prior => {
      data.course.events = prior
      await save()
    },decided.local.course.events)
    await setup()
    await click('history')
    await panel.getByRole('heading',{name:'Saved alternatives',exact:true}).waitFor()
    assert.equal(await menus.count(),2)
    const distinct = {...rows.attempts[0],ms:777}
    await upload(await seal({attempts:[distinct]},key))
    await menus.first().selectOption('0')
    await click('add')
    await text(/Choices saved here/)
    await click('history')
    await panel.getByRole('heading',{name:'Saved alternatives',exact:true}).waitFor()
    assert.equal(await menus.count(),2)
    assert.equal(await menus.first().locator('option').count(),5)
    await menus.first().selectOption('1')
    await click('add')
    await text(/Choices saved here/)
    assert.deepEqual((await stored()).local.course.events[0],displaced)
    await close()
    assert.equal((await stored()).backup,'sentinel')
    assert.deepEqual(errors,[])
  })

test('ungraded strict feedback and legacy skips survive transfer without a new vocabulary score', () => {
  const strict = {...contact,kind:'feedback',ok:null,verdict:'unverified',checkedKind:'meaning'}
  const skipped = {...contact,kind:'meaning',answer:'',effort:'Forgot',ok:false,at:at+1}
  const packet = select({},[strict,skipped],['practice'])
  assert.equal(Object.hasOwn(packet.practice[0],'ok'),false)
  assert.doesNotMatch(JSON.stringify(packet),/answer|checkedKind|local only/)
  const incoming = compare({practice:[]},[validate(packet)])
  const log = merge({sessions:[]},[],incoming.receive)
  assert.equal(log[0].kind,'feedback')
  assert.equal(log[0].ok,undefined)
  assert.equal(log[1].skipped,true)
  assert.equal(log[1].ok,false)
  assert.deepEqual(json(select({},log,['practice'])),json(packet))
  assert.equal(compare(packet,[packet]).receive.practice.length,0)
})
