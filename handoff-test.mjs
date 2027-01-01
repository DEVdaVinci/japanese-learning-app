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
  '({checkpoint, select, compare, merge, importKey, encode, random, seal, unseal, validate, publish, removeOwnCopies})'),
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
  for (const bad of [{research:{}}, JSON.parse('{"__proto__":[]}'), {completed:['<script>']},
    {attempts:[event]}, {attempts:[{...rows.attempts[0], verified:false}]},
    {practice:[{...rows.practice[0], kind:'constructor'}]}, {practice:[{...rows.practice[0], answer:'extra'}]},
    {practice:[{...rows.practice[0], word:[...word,'extra']}]}, {practice:[{...rows.practice[0], ms:-1}]}])
    assert.throws(() => validate(bad), /Invalid/)
})

test('independent branches converge, retained timestamps and duplicate contacts survive replay', () => {
  const older = {...contact, at:at-1}
  const other = select({course:{events:[],completed:['kata/0']}}, [older,older], all)
  const {send, receive, conflicts} = compare(rows, [other, other])
  assert.equal(conflicts, 0)
  assert.deepEqual(json(send), json(rows))
  const local = structuredClone(fixture)
  const log = merge(local, [contact], receive)
  assert.deepEqual(log.map(e=>e.at), [at-1,at-1,at])
  assert.equal(log[2].answer, 'local only')
  assert.deepEqual(local.course.completed, ['hira/0','kata/0'])
  assert.deepEqual(local.course.settings, fixture.course.settings)
  const replay = compare(select(local, log, all), [other,send])
  assert.deepEqual(json(replay), {send:{}, receive:{completed:[],attempts:[],practice:[]}, conflicts:0})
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
    await page.goto(url)
    await page.waitForFunction(() => ready)
    await page.evaluate(async () => {
      window.realPickerSupported = typeof window.showDirectoryPicker === 'function'
      window.showDirectoryPicker = undefined
      data.course = {events:[], completed:[], ratings:{}, overrides:[], settings:{threshold:85}}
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
    assert.equal(await page.evaluate(() => historyIndex.lookup(log[0].key).events.length),1)
    await click('export')
    await text('Encrypted copy ready')
    const exported = await panel.locator('#hf-result textarea').inputValue()
    assert.deepEqual(json(await unseal(exported,key)), json(rows))
    await panel.locator('summary').click()
    await panel.locator('#hf-setup textarea').fill(exported)
    await click('paste')
    await text(/Nothing to add/)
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
      attempts:[{...rows.attempts[0], verdict:'incorrect'}],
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
    assert.deepEqual(await stored(), merged)
    assert.equal((await files()).length,2)
    page.once('dialog', dialog => dialog.accept())
    await click('stop')
    await text(/Automatic transfer stopped.*1 of 1 files removed/)
    assert.deepEqual(await files(),[older])
    assert.deepEqual(await stored(), merged)
    await close()
    await setup()
    await upload(await seal({completed:['kata/4']},key))
    await page.evaluate(() => data.course.completed.push('unsaved/1'))
    await click('add')
    await text(/Study data changed/)
    assert.deepEqual(await stored(),merged)
    assert(await page.evaluate(() => data.course.completed.includes('unsaved/1')))
    await close()
    assert.equal((await stored()).backup,'sentinel')
    assert.deepEqual(errors,[])
  })
