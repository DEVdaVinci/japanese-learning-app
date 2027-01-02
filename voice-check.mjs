import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import vm from 'node:vm'

const window = {}
vm.runInNewContext(readFileSync('voice.js', 'utf8'), {window,Blob})
const { settingsFor, expired, size, reason, DAY, MB } = window.Voice._test
assert.equal(typeof window.Voice.open, 'function')
assert.equal(settingsFor().days, 30)
assert.equal(settingsFor().maxMB, 100)
assert.equal(settingsFor({ days: -1, maxMB: 0, rule: 'bad' }).rule, 'all')
assert.equal(settingsFor({ days: 7, maxMB: 2, rule: 'milestone' }).days, 7)
const now = 100 * DAY
const s = settingsFor()
assert.equal(expired({ created: now - 30 * DAY }, s, now), true)
assert.equal(expired({ created: now - 30 * DAY + 1 }, s, now), false)
const take = { prompt: 'synthetic', skill: 'speaking', blob: { size: MB }, milestone: false }
assert.equal(size([take, take]), 2 * MB)
assert.equal(reason([], s, take), '')
assert.match(reason([], { ...s, rule: 'milestone' }, take), /milestone/)
assert.equal(reason([], { ...s, rule: 'milestone' }, { ...take, milestone: true }), '')
assert.match(reason([take], { ...s, rule: 'first' }, take), /first take/i)
assert.equal(reason([take], { ...s, rule: 'first' }, { ...take, skill: 'listening' }), '')
assert.match(reason([take], { ...s, maxMB: 1 }, take), /limit/i)
assert.match(reason([], s, { ...take, blob: { size: 0 } }), /empty/i)

const { comparison, retention, metadata, microphoneError, triggerReasons } = window.Voice._test
const row = (id, age, extra = {}) => ({ ...take, id, created: now - age * DAY, ...extra })
const source = row(1, 40)
const ordinary = row(2, 31)
const marker = row(3, 30, { milestone: true, reference: 1 })
const recent = row(4, 5)
const latest = row(5, 0)
const library = [recent, source, latest, marker, ordinary]
assert.equal(expired(marker, s, now), false)
const plan = retention(library, s, now)
assert.equal(plan.remove.length, 1)
assert.equal(plan.remove[0], ordinary)
assert.equal(plan.risk[0], source)
assert.equal(plan.links.get(1)[0], marker)
const boundary = row(6, 23)
const upcoming = retention([boundary, row(7, 22), marker, source], s, now)
assert.equal(upcoming.soon.length, 1)
assert.equal(upcoming.soon[0], boundary)
assert.equal(retention([source, marker, row(9, 1, { milestone: true, reference: 1 })], s, now).links.get(1).length, 2)
assert.equal(retention([source, { ...marker, reference: null }], s, now).remove[0], source)
assert.equal(retention([source, { ...marker, milestone: false }], s, now).risk.length, 0)
assert.equal(comparison(library, latest, 'first'), source)
assert.equal(comparison(library, latest, 'previous'), recent)
assert.equal(comparison(library, latest, 'milestone'), marker)
assert.equal(comparison(library, latest, 'week'), marker)
assert.equal(comparison(library, latest, 'month'), marker)
assert.equal(comparison([{...source,created:now-30*DAY+1}],latest,'month'),undefined)
assert.equal(comparison([{...source,created:now-30*DAY}],latest,'month').id,source.id)
assert.equal(comparison(library, marker, 'linked'), source)
assert.equal(comparison([row(7, 40, { skill: 'other' }), row(8, 50, { prompt: 'other' })], latest, 'first'), undefined)
assert.equal(comparison([row(1, 0), latest], latest, 'previous').id, 1)
assert.equal('blob' in metadata(source), false)
assert.equal(size([metadata(marker), source]), 2 * MB)
assert.equal(reason([metadata(source)], { ...s, maxMB: 2 }, marker), '')
assert.match(microphoneError({ name: 'NotAllowedError' }), /denied/)
assert.match(microphoneError({ name: 'NotReadableError' }), /busy/)
const triggers = settingsFor({triggers:{enabled:true,assessment:true,achievement:true,days:7,event:'unassisted',skill:'speaking'}}).triggers
const input = {prompt:'synthetic',skill:'speaking',event:'lesson',rating:3}
assert.equal(settingsFor().triggers.enabled, false)
for (const change of [{enabled:'true'}, {event:'other'}, {skill:'unknown'}, {days:0}])
  assert.equal(settingsFor({triggers:{...triggers,...change}}).triggers.enabled,false)
assert.throws(() => window.Voice._test.parseArchive(' '.repeat(49 * MB - 3)+'声'),/49 MiB/)
assert.equal(triggerReasons([],settingsFor().triggers,input,now).length,0)
const oldRated = row(20, 8, {rating:1,event:'lesson'})
assert.equal(triggerReasons([oldRated],triggers,input,now).length,2)
assert.equal(triggerReasons([oldRated],triggers,{...input,event:'assisted'},now).length,0)
assert.equal(triggerReasons([oldRated],triggers,{...input,skill:'listening'},now).length,0)
assert.equal(triggerReasons([oldRated],triggers,{...input,rating:null},now).length,1)
const intervalEdge = {...oldRated,created:now-triggers.days*DAY}
assert.equal(triggerReasons([intervalEdge],triggers,input,now).length,2)
assert.equal(triggerReasons([{...intervalEdge,created:intervalEdge.created+1}],triggers,input,now).length,1)
assert.equal(triggerReasons([row(21, 1, {rating:1,event:'lesson'})],triggers,input,now).length,1)
console.log('Voice retention, comparison, capacity and microphone checks passed with synthetic data.')

// Optional integration test with a local Chromium installation and isolated origin.
if (process.env.PLAYWRIGHT_CORE) {
  const { createRequire } = await import('node:module')
  const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE)
  const browser = await chromium.launch({ executablePath: process.env.CHROME, headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 350, height: 650 }, serviceWorkers: 'block' })
    page.setDefaultTimeout(5000)
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.route('**/*', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Synthetic voice checks</title>' }))
    await page.goto('https://voice.invalid/')
    await page.addScriptTag({ content: readFileSync('voice.js', 'utf8') })
    await page.evaluate(async () => {
      const request = indexedDB.open('jla-voice', 1)
      request.onupgradeneeded = () => {
        const db = request.result
        const takes = db.createObjectStore('takes', { keyPath: 'id', autoIncrement: true })
        db.createObjectStore('settings').put({ days: 7, maxMB: 2, rule: 'all' }, 'preferences')
        for (const age of [50, 40, 4]) {
          takes.add({ prompt: 'synthetic', skill: 'speaking', created: Date.now() - age * 86400000,
            blob: new Blob(['synthetic']), milestone: age === 40 })
        }
      }
      await new Promise((resolve, reject) => {
        request.onsuccess = () => { request.result.close(); resolve() }
        request.onerror = () => reject(request.error)
      })
      window.tracksStopped = 0
      window.reports = []
      window.requests = 0
      window.openTest = () => Voice.open({ prompt: 'synthetic', skill: 'speaking', example: 'テスト',
        onPractice: result => reports.push(result) })
      Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { value: () => {
        requests++
        return new Promise((resolve, reject) => {
          window.grant = () => resolve({ getTracks: () => [{ stop: () => tracksStopped++ }] })
          window.deny = () => reject(new DOMException('Denied', 'NotAllowedError'))
        })
      } })
      window.MediaRecorder = class {
        state = 'inactive'
        start() { this.state = 'recording' }
        stop() {
          this.state = 'inactive'
          this.ondataavailable({ data: new Blob(['synthetic audio'], { type: 'audio/mp4' }) })
          queueMicrotask(() => this.onstop())
        }
      }
      await openTest()
    })
    const action = name => page.locator('[data-action="' + name + '"]')
    const click = name => action(name).click()
    const message = async pattern => assert.match(await page.locator('.status').innerText(), pattern)
    assert.equal(await page.locator('dialog:modal').count(), 1)
    assert.equal(await page.locator('.list li').count(), 2)
    assert.equal(await page.locator('.list audio').count(), 0)
    assert.equal(await page.locator('.days').inputValue(), '7')
    assert.equal(await page.evaluate(() => requests), 0)
    assert.equal(await page.locator('.trigger-enabled').isChecked(),false)
    assert.match(await page.locator('#voice-milestone-storage').textContent(),/until you delete/)
    assert.equal(await page.locator('.trigger-enabled').getAttribute('aria-describedby'),'voice-milestone-storage')
    assert.equal(await page.locator('.export-link').getAttribute('aria-describedby'),'voice-archive-privacy')
    assert(await page.evaluate(() => document.querySelector('dialog').scrollWidth <= document.querySelector('dialog').clientWidth))
    await click('record')
    await page.evaluate(() => deny())
    await message(/denied/)
    await click('record')
    // The Android pause hook must skip the system permission prompt.
    assert.equal(await page.locator('dialog.voice-dialog[open] [data-action=stop]:enabled').count(), 0)
    await click('cancel')
    await page.evaluate(() => grant())
    assert.equal(await page.evaluate(() => tracksStopped), 1)
    await click('record')
    await page.evaluate(() => grant())
    await page.locator('dialog.voice-dialog[open] [data-action=stop]:enabled').click()
    await page.locator('.preview').waitFor()
    assert.equal(await page.evaluate(() => tracksStopped), 2)
    await page.locator('.milestone').check()
    await page.locator('.rating').selectOption('3')
    await click('save')
    await page.locator('.list li').nth(2).waitFor()
    assert.deepEqual(await page.evaluate(() => reports), [], 'saving audio does not log or alter study practice')
    assert.equal(await page.locator('.preview').getAttribute('src'), null)
    const first = page.locator('.list li').first()
    await first.getByText('Compare', { exact: true }).click()
    await page.locator('.tracks audio').nth(1).waitFor()
    await click('clear')
    page.on('dialog', dialog => dialog.accept())
    await first.getByText('Keep comparison', { exact: true }).click()
    await first.getByText('Remove comparison', { exact: true }).waitFor()
    await page.getByText('Retention and milestone rules', {exact:true}).click()
    await page.locator('.days').fill('1')
    await click('settings')
    await page.locator('.risk').waitFor()
    await click('close')
    await page.evaluate(() => openTest())
    assert.equal(await page.locator('.list li').count(), 3)
    await page.locator('.filter').selectOption('risk')
    assert.equal(await page.locator('.list li').count(), 1)
    await first.getByText(/Compare with milestone from/).click()
    await page.locator('.tracks audio').nth(1).waitFor()
    await click('clear')
    await first.getByText('Delete take', { exact: true }).click()
    await page.getByText('No recordings match this filter.').waitFor()
    await page.locator('.filter').selectOption('all')
    assert.equal(await page.locator('.list li').count(), 2)
    assert.equal(await page.getByText('Remove comparison', { exact: true }).count(), 0)
    await click('record')
    await page.evaluate(() => grant())
    await page.locator('[data-action=stop]:enabled').waitFor()
    await page.evaluate(() => document.querySelector('dialog.voice-dialog[open]').close())
    await page.locator('dialog').waitFor({ state: 'detached' })
    assert.equal(await page.evaluate(() => tracksStopped), 3)
    await page.evaluate(() => openTest())
    assert.equal(await page.locator('.list li').count(), 2)
    await click('record')
    await page.keyboard.press('Escape')
    await page.locator('dialog').waitFor({ state: 'detached' })
    await page.evaluate(() => grant())
    assert.equal(await page.evaluate(() => tracksStopped), 4)
    // No native bridge is required: a hidden page cancels the pending request,
    // and a late permission grant must immediately release its stream.
    await page.evaluate(() => openTest())
    await click('record')
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable:true, value:true })
      document.dispatchEvent(new Event('visibilitychange'))
      grant()
    })
    await page.waitForFunction(() => tracksStopped === 5)
    await page.evaluate(() => Object.defineProperty(document, 'hidden', { configurable:true, value:false }))
    await click('record')
    await page.evaluate(() => grant())
    await page.locator('[data-action=stop]:enabled').waitFor()
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable:true, value:true })
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await page.waitForFunction(() => tracksStopped === 6)
    await page.locator('.preview').waitFor()
    assert.equal(await page.locator('.list li').count(), 2)
    await page.evaluate(() => Object.defineProperty(document, 'hidden', { configurable:true, value:false }))
    await click('close')
    await page.evaluate(async () => {
      const request=indexedDB.open('jla-voice',2)
      const db=await new Promise((resolve,reject)=>{request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error)})
      const tx=db.transaction(['takes','catalog','settings'],'readwrite')
      const record={id:999,prompt:'new synthetic',skill:'speaking',event:'lesson',rating:1,
        milestone:false,created:Date.now()-8*86400000,blob:new Blob(['earlier'],{type:'audio/wav'})}
      tx.objectStore('takes').put(record); tx.objectStore('catalog').put(Voice._test.metadata(record))
      tx.objectStore('settings').put({days:30,maxMB:2,rule:'all'},'preferences')
      await new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error)})
      db.close()
      await Voice.open({prompt:'new synthetic',skill:'speaking',event:'lesson',onPractice:result=>reports.push(result)})
    })
    await page.getByText('Automatic milestone choices',{exact:true}).click()
    await page.locator('.trigger-preset').selectOption('combined')
    await page.locator('.trigger-event').selectOption('unassisted')
    await page.locator('.trigger-skill').selectOption('speaking')
    await click('trigger-settings')
    await page.waitForFunction(() => document.querySelector('.status').textContent.includes('choices saved'))
    await click('record')
    await page.evaluate(() => grant())
    await page.locator('[data-action=stop]:enabled').click()
    await page.locator('.preview').waitFor()
    assert.equal(await page.locator('.milestone').isChecked(),true)
    assert.equal(await page.locator('.list li').count(),1,'no automatic save before optional achievement rating')
    await page.locator('.rating').selectOption('2')
    await page.waitForFunction(() => document.querySelector('.status').textContent.includes('Matching milestone saved'))
    assert.equal(await page.locator('.list li').count(),2)
    assert.match(await page.locator('.list li').first().innerText(),/First saved take in 7 days/)
    assert.match(await page.locator('.list li').first().innerText(),/Self-rating improved from 1 to 2/)
    assert.deepEqual(await page.evaluate(() => reports), [])
    await click('close')
    const archiveReasons=await page.evaluate(async () => {
      const request=indexedDB.open('jla-voice',2)
      const db=await new Promise((resolve,reject)=>{request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error)})
      const get=db.transaction('catalog').objectStore('catalog').getAll()
      const all=await new Promise((resolve,reject)=>{get.onsuccess=()=>resolve(get.result);get.onerror=()=>reject(get.error)})
      const row=all.find(r=>r.prompt==='new synthetic' && r.milestone)
      const archived=Voice._test.parseArchive(await Voice._test.makeArchive(db,[row.id]))[0]
      db.close()
      const old = all.find(r=>r.id===999)
      const settings = {days:30}
      const later = Date.now()+31*Voice._test.DAY
      const plan = Voice._test.retention([old,row],settings,later)
      return {reasons:archived.reasons,event:archived.event,protected:archived.milestone,
        expired:plan.remove.map(r=>r.id)}
    })
    assert.deepEqual(archiveReasons,{reasons:['First saved take in 7 days','Self-rating improved from 1 to 2'],
      event:'lesson',protected:true,expired:[999]})
    await page.evaluate(() => Voice.open({prompt:'assisted synthetic',skill:'speaking',event:'lesson',play:()=>{}}))
    await page.getByText('Automatic milestone choices',{exact:true}).click()
    await page.locator('.trigger-preset').selectOption('assessment')
    await click('trigger-settings')
    await page.waitForFunction(() => document.querySelector('.status').textContent.includes('choices saved'))
    await click('model')
    await click('record')
    await page.evaluate(() => grant())
    await page.locator('[data-action=stop]:enabled').click()
    await page.locator('.preview').waitFor()
    assert.equal(await page.locator('.milestone').isChecked(),false,'model makes the take assisted')
    assert.match(await page.locator('.list').innerText(),/No recordings/)
    await click('close')

    // A preview can outlive an opt-out made in another window. Simulate the
    // other window using a second real connection to this disposable origin.
    await page.evaluate(async () => {
      const request = indexedDB.open('jla-voice',2)
      const db = await new Promise((resolve,reject) => {
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
      window.otherDB = db
      window.enableAuto = enabled => new Promise((resolve,reject) => {
        const tx = db.transaction('settings','readwrite')
        const settings = tx.objectStore('settings')
        const get = settings.get('preferences')
        get.onsuccess = () => {
          const prefs = get.result
          prefs.triggers.enabled = enabled
          settings.put(prefs,'preferences')
        }
        tx.oncomplete = resolve
        tx.onabort = () => reject(tx.error)
      })
      await Voice.open({prompt:'revoked synthetic',skill:'speaking',event:'lesson'})
      await enableAuto(false)
    })
    await click('record')
    await page.evaluate(() => grant())
    await page.locator('[data-action=stop]:enabled').click()
    await page.waitForFunction(() => document.querySelector('.status').textContent.includes('No automatic save'))
    assert.equal(await page.locator('.preview').isVisible(),true)
    assert.equal(await page.locator('.milestone').isChecked(),false)
    assert.equal(await page.locator('.trigger-enabled').isChecked(),false)
    assert.equal(await page.locator('.trigger-reasons').textContent(),'')
    assert.match(await page.locator('.list').innerText(),/No recordings/)
    await click('close')

    await page.evaluate(async () => {
      await enableAuto(true)
      await Voice.open({prompt:'concurrent synthetic',skill:'speaking',event:'lesson'})
      const tx = otherDB.transaction(['takes','catalog'],'readwrite')
      const row = {id:5000,prompt:'concurrent synthetic',skill:'speaking',event:'lesson',created:Date.now(),
        rating:null,milestone:false,blob:new Blob(['synthetic bytes'],{type:'audio/wav'})}
      tx.objectStore('takes').put(row)
      tx.objectStore('catalog').put(Voice._test.metadata(row))
      await new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error)})
    })
    await click('record')
    await page.evaluate(() => grant())
    await page.locator('[data-action=stop]:enabled').click()
    await page.waitForFunction(() => document.querySelector('.status').textContent.includes('No automatic save'))
    assert.match(await page.locator('.list').innerText(),/concurrent synthetic/)
    assert.equal(await page.locator('.list li').count(),1)
    assert.equal(await page.locator('.milestone').isChecked(),false)
    assert.deepEqual(await page.evaluate(() => reports), [])
    await click('close')

    // Editing an interval in a stale settings panel cannot undo a separate opt-out.
    await page.evaluate(async () => {
      await Voice.open({prompt:'stale options',skill:'speaking',event:'lesson'})
      await enableAuto(false)
    })
    await page.getByText('Automatic milestone choices',{exact:true}).click()
    assert(await page.locator('.trigger-enabled').isChecked())
    await page.locator('.trigger-days').fill('5')
    await click('trigger-settings')
    await page.waitForFunction(() => document.querySelector('.status').textContent.includes('another window'))
    assert.equal(await page.locator('.trigger-enabled').isChecked(),false)
    await click('close')

    await page.evaluate(async () => {
      await Voice.open({prompt:'opt-out synthetic',skill:'speaking',event:'lesson'})
    })
    await page.getByText('Automatic milestone choices',{exact:true}).click()
    await page.locator('.trigger-preset').selectOption('combined')
    await click('trigger-settings')
    await page.waitForFunction(() => document.querySelector('.status').textContent.includes('choices saved'))
    await click('record')
    await page.evaluate(() => grant())
    await page.locator('[data-action=stop]:enabled').click()
    await page.locator('.preview').waitFor()
    assert(await page.locator('.milestone').isChecked())
    await page.locator('.trigger-days').fill('')
    await page.locator('.trigger-preset').selectOption('off')
    await click('trigger-settings')
    await page.waitForFunction(() => document.querySelector('.status').textContent.includes('choices saved'))
    assert.equal(await page.locator('.milestone').isChecked(),false)
    await page.locator('.rating').selectOption('3')
    await click('save')
    await page.waitForFunction(() => document.querySelector('.status').textContent.includes('Recording saved locally'))
    assert.equal(await page.locator('.list li').count(),1)
    assert.doesNotMatch(await page.locator('.list li').first().innerText(),/Milestone|First saved take/)
    await click('close')

    const bounds = await page.evaluate(async () => {
      const {makeArchive,parseArchive} = Voice._test
      const tx = otherDB.transaction('takes','readwrite')
      const store = tx.objectStore('takes')
      const ids = Array.from({length:1000},(_,i)=>10000+i)
      const blob = new Blob(['音'],{type:'audio/wav'})
      for (const id of ids) store.add({id,created:id,prompt:'合成',skill:'speaking',milestone:false,rating:null,blob})
      store.add({id:12000,created:100,prompt:'test',skill:'speaking',milestone:false,rating:null,
        blob:new Blob(['synthetic'],{type:'application/octet-stream'})})
      await new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error)})
      const parsed = parseArchive(await makeArchive(otherDB,ids))
      const error = selected => makeArchive(otherDB,selected).then(() => '',e => e.message)
      const detail = {count:parsed.length, last:await parsed.at(-1).blob.text(),
        over:await error([...ids,12000]), unsupported:await error([12000])}
      otherDB.close()
      return detail
    })
    assert.equal(bounds.count,1000)
    assert.equal(bounds.last,'音')
    assert.match(bounds.over,/1,000/)
    assert.match(bounds.unsupported,/unsupported/)
    assert.deepEqual(errors, [])
    console.log('Synthetic voice upgrade, permission, comparison, cross-window opt-out and archive boundaries passed.')
  } finally {
    await browser.close()
  }
}
