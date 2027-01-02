// node recovery-test.mjs
// Set PLAYWRIGHT_CORE and CHROME as for browser-check.cjs to include the isolated IndexedDB test.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {webcrypto, createHash} from 'node:crypto'
import vm from 'node:vm'

const source = readFileSync(new URL('./recovery.js', import.meta.url), 'utf8')
const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8')
const window = {crypto: webcrypto}
// Exercise private helpers without adding a second public API to the app.
vm.runInNewContext(source.replace('Object.freeze({open,', 'Object.freeze({open, backup, parse, preview,'),
  {window, TextEncoder, structuredClone})
const {backup, parse, preview} = window.Recovery
const at = 1700000000000
const word = ['ねこ', 'cat']
const key = JSON.stringify(word)
const first = [{mode: 'kana', count: 1, cue: 'text'}]
const prefs = {first, fix: first, goal: 6, budget: 15, auto: false, guided: true, speak: false, boundary: true}
const session = {id: at, name: 'Synthetic', method: 'Adaptive', count: 2, at: at + 50,
  tracked: true, complete: false, breaks: [], prefs, ms: 50, summary: [{n: 2, right: 1, title: 'Words 1–2'}]}
const local = {revision: 77, method: 'Adaptive', count: 2, selected: 0, prefs, run: null,
  course: {events: [{key: 'hira/0/1', skill: 'kana reading', at, verified: true, verdict: 'correct'}],
    completed: ['hira/0'], ratings: {}, overrides: [], settings: {threshold: 90, maxDays: 60, interval: 7, retries: 1}},
  lists: [{name: 'Synthetic', words: [word, ['いぬ', 'dog']]}], sessions: [session],
  plans: {'2026-05-05': [word]}, previews: [{at, key, lang: 'ja'}]}
const practice = [
  {at, key, word, session: at, kind: 'model', ms: 1, method: 'Adaptive', plays: [{at, lang: 'ja'}]},
  {at, key, word, session: at, kind: 'initial', mode: 'kana', ms: 49, method: 'Adaptive',
    ok: true, answer: 'ねこ', guesses: undefined}
]
const file = await backup(local, practice)
const json = value => JSON.parse(JSON.stringify(value))
const pageOne = {id:'ref_1',unit:'hira/0',label:'Synthetic private label',text:'手書きのメモ\n</textarea><img src=x> Private synthetic note'}
const pageTwo = {id:'ref-2',unit:'retired-unit/89',label:'Archived reference',text:'Synthetic second page'}

test('private reference pages round-trip in full backups only, including removed units', async () => {
  const profile = pausedFeedback()
  profile.course.bookPages = [pageTwo,pageOne]
  const saved = await parse(await backup(profile, practice))
  assert.deepEqual(json(saved.local.course.bookPages),profile.course.bookPages)
  const fresh = await preview({local:profile,stored:{practice}},await backup(profile,practice))
  assert.equal(fresh.same,true)
  profile.course.bookPages[0] = {...pageTwo,text:'Revised note'}
  assert.equal((await preview({local:profile,stored:{practice}},await backup(saved.local,practice))).same,false)

  // Exercise the production projections before encryption or export.
  const env = {window:{},TextEncoder,TextDecoder,atob,btoa,structuredClone}
  const handoff = readFileSync(new URL('./handoff.js', import.meta.url), 'utf8')
  const research = readFileSync(new URL('./research.js', import.meta.url), 'utf8')
  vm.runInNewContext(handoff.replace('window.Handoff =', 'window.select = select; window.Handoff ='), env)
  vm.runInNewContext(research.replace('window.Research =', 'window.summary = summary; window.Research ='), env)
  const incoming = saved.local
  const without = structuredClone(incoming)
  delete without.course.bookPages
  for (const projection of [
    data => env.window.select(data,saved.practice,['completed','attempts','practice']),
    data => env.window.summary(data,saved.practice,['activity','context','reflection','experiment'])
  ]) assert.deepEqual(json(projection(incoming)),json(projection(without)))
})

test('page format, unique IDs and text limits apply at boot, export and verified import', async () => {
  const profile = pages => ({...local,course:{...local.course,bookPages:pages}})
  const maximum = {id:'x'.repeat(64),unit:'a'.repeat(80)+'/123456',label:'名'.repeat(120),text:'日'.repeat(12000)}
  const collection = [maximum, ...Array.from({length:119},(_,i)=>({...pageOne,id:'note_'+i,label:'Page '+i}))]
  window.Recovery.checkStartup(profile([pageOne,{...pageTwo,label:pageOne.label}]),practice)
  window.Recovery.checkStartup(profile(collection),practice)
  const saved = await parse(await backup(profile(collection),practice))
  assert.deepEqual(json(saved.local.course.bookPages),collection)
  for (const pages of [null,{},[null],[pageOne,{...pageTwo,id:pageOne.id}],
    [pageOne,{...pageOne,id:pageTwo.id,label:' '+pageOne.label+' '}],[...collection,pageTwo],
    ...[{id:''},{id:'a/b'},{id:'x'.repeat(65)},{id:7},{unit:'section'},
      {unit:'a'.repeat(81)+'/3'},{unit:'unit/0000000'},{unit:null},
      {label:'a\nb'},{label:'a\rb'},{label:'a\0b'},{label:' '},{label:'名'.repeat(121)},
      {text:' '},{text:[]},{text:'a\0b'},{text:'日'.repeat(12001)},{image:'private'},
      {id:undefined}].map(change=>[{...pageOne,...change}])]) {
    const candidate = profile(pages)
    assert.throws(()=>window.Recovery.checkStartup(candidate,practice),/incomplete/)
    await assert.rejects(backup(candidate,practice),/invalid/)
    const payload = JSON.parse(file)
    delete payload.sha256
    payload.local.course.bookPages = pages
    payload.sha256 = createHash('sha256').update(JSON.stringify(payload)).digest('hex')
    await assert.rejects(parse(JSON.stringify(payload)),/invalid/)
  }
})

test('startup distinguishes a new database from missing or malformed study history', () => {
  const {checkStartup} = window.Recovery
  const legacy = {...local}
  for (const field of ['prefs','plans','previews','run','course']) delete legacy[field]
  const original = json(legacy)
  checkStartup(undefined, [])
  checkStartup(legacy, practice)
  assert.deepEqual(legacy, original)
  assert.throws(() => checkStartup(undefined, practice), /incomplete/)
  assert.throws(() => checkStartup(false, []), /incomplete/)
  assert.throws(() => checkStartup(local, [{...practice[0],key:'unrelated'}]), /incomplete/)
  assert.throws(() => checkStartup({...local, sessions:[{...session, summary:[{title:'<bad>'}]}]}, []), /incomplete/)
})

function pausedFeedback() {
  const course = structuredClone(local.course)
  const question = {key: 'hira/0/1', unit: 'hira/0', skill: 'kana reading', prompt: 'Read い', answers: ['i']}
  const paused = (kind, grade) => {
    course.events.push(grade)
    return {kind, grade, results: [grade], version: 1, queue: [question], pos: 0,
      draft: grade.input, elapsed: 450, active: 0, started: grade.at - 450, at: grade.at - 450, mode: 'system'}
  }
  course.settings.policy = 'manual'
  course.settings.mix = true
  course.assessment = paused('Placement', {...course.events[0], at: at + 1000, input: 'e', verified: false, verdict: 'unverified'})
  course.session = paused('Lesson', {...course.events[0], at: at + 2000, input: 'a', verdict: 'incorrect'})
  return {...local, course}
}

test('resumed retry and self-check update history and can be backed up again', async () => {
  const original = pausedFeedback()
  const restored = await parse(await backup(original, practice))
  const c = restored.local.course
  // These are the edits made in study.js while paused feedback is on screen.
  c.session.grade.requestedRetry = true
  c.assessment.grade.selfChecked = true
  c.assessment.grade.rating = 'yes'
  assert.equal(c.session.results[0].requestedRetry, true)
  assert.equal(c.assessment.results[0].rating, 'yes')
  const saved = await parse(await backup(restored.local, restored.practice))
  assert.deepEqual(json(saved.local.course.events[0]), original.course.events[0])
  assert.equal(saved.local.course.events[1].rating, 'yes')
  assert.equal(saved.local.course.events[2].requestedRetry, true)
  assert.equal(saved.local.course.session.draft, 'a')
  assert.equal(saved.local.course.assessment.draft, 'e')
  assert.deepEqual(json(saved.local.course.settings), original.course.settings)
})

test('a paused assessment and a delayed review keep their own versions, answers and preferences', async () => {
  const original = pausedFeedback()
  const {assessment, session, settings} = original.course
  assessment.courseVersion = '0.5.2'
  session.courseVersion = '0.5.3'
  session.kind = 'Delayed review'
  session.queue = [{...session.queue[0], transcript: true}]
  session.text = true
  session.source = 'transcript'
  session.grade.key += '/reading'
  session.grade.skill = 'reading'
  session.grade.assisted = true
  for (const mix of [false, true]) {
    for (const selfCheck of [false, true]) {
      Object.assign(settings, {mix, selfCheck})
      const saved = await parse(await backup(original, practice))
      assert.deepEqual(json(saved.local.course), original.course)
      assert.equal(saved.local.course.session.grade, saved.local.course.events[2])
      assert.equal(saved.local.course.assessment.grade, saved.local.course.events[1])
    }
  }
  for (const field of ['session', 'assessment']) {
    const altered = structuredClone(original)
    altered.course[field].courseVersion = '<bad>'
    await assert.rejects(backup(altered, practice), /invalid/)
  }
  settings.selfCheck = 'true'
  await assert.rejects(backup(original, practice), /invalid/)
})

test('seven-day follow-up eligibility survives a transfer with a paused placement and a draft', async () => {
  vm.runInNewContext(readFileSync(new URL('./field-review.js', import.meta.url), 'utf8'), {window})
  const original = pausedFeedback()
  const c = original.course
  const learned = {...c.session.queue[0], chapter: 'hira'}
  for (const event of c.events) event.unit = learned.unit
  const delayed = {...learned, key: learned.unit+'/delayed', prompt: 'Delayed check', answers: ['a']}
  const bank = [learned, delayed]
  // The last attempted prompt sets the start of the seven-day window.
  const dueAt = c.events.at(-1).at + 7 * 86400000
  Object.assign(c.session, {kind: 'Seven-day follow-up', queue: [delayed], results: [], grade: null,
    draft: 'a', started: dueAt, at: dueAt, courseVersion: '0.5.2'})
  const transfer = await backup(original, practice)
  const restored = await parse(transfer)
  const course = restored.local.course
  assert.equal(window.Followup.due(course, bank, dueAt - 1).length, 0)
  assert.equal(window.Followup.due(course, bank, dueAt)[0].key, delayed.key)
  assert.equal(course.session.draft, 'a')
  const item = {key: delayed.key, unit: delayed.unit, skill: delayed.skill, verified: true,
    verdict: 'correct', startedAt: dueAt, at: dueAt + 150}
  window.Followup.collect(course, item, delayed, bank)
  assert.equal(item.followup, true)
  course.events.push(item)
  course.session.results.push(item)
  course.session.grade = item
  const second = await parse(await backup(restored.local, restored.practice))
  assert.equal(window.Followup.due(second.local.course, bank, dueAt + 500).length, 0)
  assert.equal(second.local.course.session.grade, second.local.course.events.at(-1))
  const duplicate = await preview({local: second.local, stored: {practice: second.practice}},
    await backup(second.local, second.practice))
  assert.equal(duplicate.same, true)
})

test('v1 round trip preserves chronology even when timestamps and words coincide', async () => {
  const decoded = await parse(file)
  assert.deepEqual(json(decoded.local), json(local))
  assert.deepEqual(json(decoded.practice), json(practice))
  const source = {local: {...local, revision: 1}, stored: {practice}}
  const {same, id} = await preview(source, file)
  assert(same)
  source.stored = {practice: [], last: {id}}
  const next = await preview(source, file)
  assert(!next.same && next.replay)
})

test('exporting a legacy annotation switch twice cannot trigger replacement or opt in', async () => {
  for (const enabled of [undefined, 'true', 1, null, false]) {
    const profile = {...local, research: {actions: [], trials: [], enabled}}
    const source = {local: profile, stored: {practice}}
    const copy = await backup(profile, practice)
    const {same, input} = await preview(source, copy)
    assert.equal(input.local.research.enabled, false)
    assert.equal(profile.research.enabled, enabled)
    assert.equal(same, true)
  }
})

test('a paused lesson retains its exercise, partial answer, and pen strokes', async () => {
  const run = {...session, id: at + 123, words: local.lists[0].words, methods: ['Adaptive', 'Adaptive'],
    repeated: [true, false], queue: [0, 1], pos: 0, step: 0, attempt: 0, plan: [{items: [0, 1]}],
    results: [], missing: [], elapsed: 5, total: 7, page: 'practice', reason: 'Paused',
    practice: {i: 0, steps: first, index: 0, rep: 0, tries: 0, answer: 'ね', strokes: [[[1, 2]]]}}
  const saved = await parse(await backup({...local, run}, practice))
  assert.deepEqual(json(saved.local.run), json(run))
  await assert.rejects(backup({...local, run: {...run, pos: 99}}, practice), /invalid/)
})

test('incomplete, damaged, incompatible and malformed rechecksummed files fail closed', async () => {
  await assert.rejects(parse(file.slice(0, -2)), /incomplete/i)
  await assert.rejects(parse(file.replace('Synthetic', 'Changed')), /checksum/i)
  await assert.rejects(parse(file.replace('"version":1', '"version":2')), /v1/)
  for (const mutate of [
    x => x.local.lists = [],
    x => x.local.selected = -1,
    x => x.local.prefs.first[0].count = '3" onfocus="oops',
    x => x.local.plans['<img>'] = [word],
    x => x.local.sessions[0].summary[0].title = '<script>',
    x => x.local.course.settings.threshold = '<img>',
    x => x.local.course.events = [null],
    x => x.local.sessions[0].breaks = [{start: 1, end: 2, reason: '<img>'}],
    x => x.practice[0].kind = 'constructor',
    x => x.practice[0].key = 'mismatch',
    x => x.practice[0].plays[0].lang = '<img>',
    x => x.practice[0].ms = -1,
    x => x.practice[0].position = '"><img>',
    x => x.local.extra = JSON.parse('{"__proto__":true}')
  ]) {
    const payload = JSON.parse(file)
    delete payload.sha256
    mutate(payload)
    payload.sha256 = createHash('sha256').update(JSON.stringify(payload)).digest('hex')
    await assert.rejects(parse(JSON.stringify(payload)), /invalid/)
  }
})

const browserOptions = {skip: !process.env.CHROME && 'Set CHROME and PLAYWRIGHT_CORE for the browser test'}
test('offline overlay, interrupted transfers, concurrency, rollback and idempotence', browserOptions, async t => {
  const incoming = pausedFeedback()
  incoming.course.bookPages = [pageOne,pageTwo]
  const file = await backup(incoming, practice)
  const {chromium} = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core')
  const browser = await chromium.launch({headless: true, executablePath: process.env.CHROME})
  t.after(() => browser.close())
  const context = await browser.newContext({viewport: {width: 360, height: 740}, serviceWorkers: 'block'})
  const errors = []
  // A fresh browser context and synthetic origin only. Intercept every request locally.
  const url = 'https://recovery.invalid/'
  const startupTimeout = 30000
  await context.route('**/*', r => r.request().url() === url ?
    r.fulfill({contentType: 'text/html; charset=UTF-8', body: html.replace(/<script src=.*?<\/script>/g, '')}) :
    r.abort())
  async function waitForStudy(page, revision) {
    // An HTML load can precede the app's IndexedDB read. On restore, also
    // require a fresh document, even though navigation keeps the same URL.
    await page.waitForFunction(expected =>
      !document.beforeRestore && document.readyState === 'complete' &&
      typeof ready !== 'undefined' && ready &&
      (expected === undefined || data.revision === expected),
    revision, {timeout: startupTimeout})
  }
  async function tab() {
    const page = await context.newPage()
    page.on('pageerror', error => errors.push(error.message))
    page.setDefaultTimeout(5000)
    page.setDefaultNavigationTimeout(startupTimeout)
    await page.addInitScript({content: source})
    await page.goto(url)
    await waitForStudy(page)
    return page
  }
  const page = await tab()
  const open = () => page.evaluate(() => window.Recovery.open(db, data, log))
  const panel = page.locator('#jla-recovery')
  const button = action => panel.locator('[data-do="' + action + '"]')
  const click = action => button(action).click()
  const text = expected => panel.getByText(expected).first().waitFor()
  const close = async () => {
    await click('close')
    await panel.waitFor({state: 'detached'})
  }
  async function upload(content) {
    await panel.locator('input[type=file]').setInputFiles({
      name: 'fixture.json', mimeType: 'application/json', buffer: Buffer.from(content)
    })
  }
  async function stored() {
    return page.evaluate(async () => new Promise((resolve, reject) => {
      const tx = db.transaction(['state', 'practice'])
      const state = tx.objectStore('state')
      const rows = ['local', 'recovery.pending', 'recovery.previous', 'recovery.last',
        'recovery.saved', 'unrelated'].map(k => state.get(k))
      const history = tx.objectStore('practice').getAll()
      tx.onabort = () => reject(tx.error)
      tx.oncomplete = () => {
        const [local, pending, previous, last, saved, unrelated] = rows.map(row => row.result)
        resolve({local, pending, previous, last, saved, unrelated, practice: history.result})
      }
    }))
  }
  async function confirm() {
    await panel.locator('input[type=checkbox]').check()
    await click('restore')
  }
  async function commit(revision) {
    await page.evaluate(() => { document.beforeRestore = true })
    await confirm()
    await waitForStudy(page, revision)
    const persisted = await stored()
    assert.equal(persisted.local.revision, revision)
    assert.equal(persisted.last.revision, revision)
    assert.equal(persisted.pending, undefined)
    assert.deepEqual(await page.evaluate(() => log), persisted.practice)
    return persisted
  }

  await open()
  await click('save')
  await text('Device backup saved.')
  assert.equal((await stored()).local, undefined)
  await page.keyboard.press('Escape')
  await panel.waitFor({state: 'detached'})
  // Create a real paused app session in this otherwise empty test database.
  await page.evaluate(async course => {
    db.transaction('state', 'readwrite').objectStore('state').put(42, 'unrelated')
    data.course = course
    start()
    finishCard()
    data.run.practice.answer = 'partial'
    pauseRun('Paused')
    await save()
  }, {...local.course, bookPages:[{...pageOne, text:'This profile has a different draft.'}]})
  const before = await stored()
  await open()
  await text(/full text of saved private reference pages/)
  await click('export')
  await text(/full text of saved private reference pages/)
  const exported = await panel.locator('textarea').inputValue()
  assert.deepEqual(json((await parse(exported)).local), json(before.local))
  await click('home')
  await upload(file.slice(0, -1))
  await text(/incomplete/i)
  assert.deepEqual(await stored(), before)
  await upload(file)
  await text('Compare profiles')
  const counts = () => panel.getByRole('row',{name:/Private reference pages/}).locator('td').allTextContents()
  assert.deepEqual(await counts(),['1','2'])
  assert.doesNotMatch(await panel.innerText(),/Synthetic private label|synthetic note|different draft/)
  assert.equal(await panel.locator('img').count(),0)
  assert(await button('restore').isDisabled())
  assert(await panel.evaluate(d => d.scrollWidth <= d.clientWidth + 1))
  const staged = await stored()
  assert.equal(staged.pending.file, file)
  assert.deepEqual(staged.local, before.local)
  await close()
  await page.reload()
  await waitForStudy(page)
  await open()
  await text(/Resumed an unfinished/)
  // Abort after clear, adds, rollback and local writes were issued.
  await page.evaluate(() => {
    const original = IDBObjectStore.prototype.delete
    IDBObjectStore.prototype.delete = function (key) {
      const request = original.call(this, key)
      if (key === 'recovery.pending') {
        IDBObjectStore.prototype.delete = original
        request.onsuccess = () => this.transaction.abort()
      }
      return request
    }
  })
  await confirm()
  await text(/interrupted/)
  assert.deepEqual(await stored(), staged)
  const other = await tab()
  await other.evaluate(() => save())
  const changed = await stored()
  await click('restore')
  await text(/Study data changed/)
  assert.deepEqual(await stored(), changed)
  await close()
  await page.reload()
  await waitForStudy(page)
  await open()
  await text(/profile changed after/)
  await click('discard')
  await text(/Preview discarded/)
  await panel.locator('summary').click()
  await panel.locator('textarea').fill(file)
  await click('paste')
  await text('Compare profiles')
  const after = await commit(changed.local.revision + 1)
  assert.equal(after.local.lists[0].name, 'Synthetic')
  assert.deepEqual(after.local.course.bookPages,[pageOne,pageTwo])
  assert(await page.evaluate(() => {
    const {session, assessment, events} = data.course
    return session.grade === events[2] && session.grade === session.results[0] &&
      assessment.grade === events[1] && assessment.grade === assessment.results[0]
  }), 'feedback links survived the restore transaction and reload')
  assert.deepEqual(after.practice, json(practice))
  assert.equal(after.unrelated, 42)
  assert.equal(after.saved, before.saved)
  assert.deepEqual(json((await parse(after.previous)).local), json(changed.local))
  assert.match(await other.evaluate(() => save().catch(e => e.message)), /Another tab/)
  await open()
  await upload(file)
  await text(/already matches/)
  assert.deepEqual(await stored(), after)
  await close()
  await page.evaluate(() => { data.prefs.goal = 7; return save() })
  await open()
  await upload(file)
  await text(/already restored/)
  assert(await button('restore').isDisabled())
  await click('discard')
  await text(/Preview discarded/)
  assert.equal((await stored()).local.prefs.goal, 7)
  await click('previous')
  await text('Compare profiles')
  assert.deepEqual(await counts(),['2','1'])
  const reverted = await commit(after.local.revision + 2)
  assert.deepEqual(reverted.local, {...changed.local, revision: after.local.revision + 2})
  assert.deepEqual(reverted.practice, changed.practice)
  assert.equal(await page.evaluate(() => screen), 'paused')
  assert.deepEqual(errors, [])
})
