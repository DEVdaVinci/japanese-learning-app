// Set CHROME and PLAYWRIGHT_CORE as in browser-check.cjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {readFileSync} from 'node:fs'

test('damaged startup stays read-only through preview, archives and restores atomically',
  {skip: !process.env.CHROME && 'Set CHROME and PLAYWRIGHT_CORE'}, async t => {
    const {chromium} = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core')
    const browser = await chromium.launch({executablePath: process.env.CHROME, headless: true})
    t.after(() => browser.close())
    const context = await browser.newContext({serviceWorkers: 'block', viewport: {width: 360, height: 740}})
    const origin = 'https://startup.invalid/'
    const fixtures = new Map(['index.html', 'recovery.js', 'startup-recover.js'].map(name =>
      [name, readFileSync(new URL('./' + name, import.meta.url), 'utf8')]))
    await context.route('**/*', route => {
      const url = route.request().url()
      if (url === origin) return route.fulfill({contentType: 'text/html; charset=utf-8', body: fixtures.get('index.html')})
      const script = url.slice(origin.length)
      if (url.startsWith(origin) && ['recovery.js', 'startup-recover.js'].includes(script)) {
        return route.fulfill({contentType: 'application/javascript', body: fixtures.get(script)})
      }
      return route.abort()
    })
    const page = await context.newPage()
    page.setDefaultTimeout(15000)
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    const panel = page.locator('#jla-recovery')
    const button = action => panel.locator('[data-do="' + action + '"]')
    const click = action => button(action).click()
    const stored = () => page.evaluate(() => new Promise((resolve, reject) => {
      const tx = db.transaction(['state', 'practice'])
      const state = tx.objectStore('state')
      const values = state.getAll()
      const keys = state.getAllKeys()
      const practice = tx.objectStore('practice').getAll()
      tx.onabort = () => reject(tx.error)
      tx.oncomplete = () => resolve({
        state: Object.fromEntries(keys.result.map((key, i) => [key, values.result[i]])),
        practice: practice.result
      })
    }))
    await page.goto(origin)
    await page.waitForFunction(() => ready)
    await page.evaluate(() => Recovery.open(db, data, log))
    await click('save')
    await panel.getByText('Device backup saved.').waitFor()
    await click('close')
    const attack = '</textarea><img src=x onerror="window.executed=true">'
    await page.evaluate(name => new Promise((resolve, reject) => {
      const tx = db.transaction(['state', 'practice'], 'readwrite')
      const state = tx.objectStore('state')
      state.put({revision: 14, lists: null, name, playbackLog: [{status: 'started'}]}, 'local')
      state.put({at: name}, 'recovery.last')
      state.put({file: name}, 'recovery.previous')
      state.put({file: name, base: null}, 'recovery.pending')
      state.put(123, 'unrelated')
      tx.objectStore('practice').add({answer: name})
      tx.oncomplete = resolve
      tx.onabort = () => reject(tx.error)
    }), attack)
    const original = await stored()
    await page.reload()
    await button('raw').waitFor()
    assert.equal(await page.evaluate(() => ready), false)
    await click('raw')
    const raw = await panel.locator('textarea').inputValue()
    assert.deepEqual(JSON.parse(raw), {format: 'jla-damaged', version: 1,
      local: original.state.local, practice: original.practice})
    await click('home')
    await panel.locator('summary').click()
    await panel.locator('textarea').fill(raw)
    await click('paste')
    await panel.getByText(/Choose a Japanese Learning App/).waitFor()
    assert.equal(await page.evaluate(() => !!window.executed || !!document.querySelector('img[src=x]')), false)
    await click('saved')
    await panel.getByText('Compare profiles').waitFor()
    assert(await button('restore').isDisabled())
    await click('discard')
    assert.deepEqual(await stored(), original)
    await click('saved')
    await panel.locator('input[type=checkbox]').check()
    // Interrupt the transaction after both stores and the archive have been written.
    await page.evaluate(() => {
      const put = IDBObjectStore.prototype.put
      IDBObjectStore.prototype.put = function (value, key) {
        const request = put.call(this, value, key)
        if (key === 'recovery.damaged') {
          IDBObjectStore.prototype.put = put
          request.onsuccess = () => this.transaction.abort()
        }
        return request
      }
    })
    await click('restore')
    await panel.getByText(/interrupted/).waitFor()
    assert.deepEqual(await stored(), original)
    await click('restore')
    await page.waitForFunction(() => ready && data.revision === 15)
    const after = await stored()
    assert.equal(after.state['recovery.damaged'], raw)
    assert.equal(after.state['recovery.saved'], original.state['recovery.saved'])
    assert.equal(after.state.unrelated, 123)
    assert.deepEqual(after.practice, [])
    await page.evaluate(() => Recovery.open(db, data, log))
    await click('archive')
    assert.equal(await panel.locator('textarea').inputValue(), raw)
    await click('close')
    await page.goto(origin + '#recover')
    await page.reload()
    await button('raw').waitFor()
    assert.deepEqual(await stored(), after)
    await click('close')
    // A partial IndexedDB migration can leave normal-looking lists next to a
    // history row with a mismatched identity. Catch it before playback repair
    // writes a new revision or the practice index groups contacts incorrectly.
    await page.evaluate(() => new Promise((resolve,reject)=>{
      const tx = db.transaction(['state','practice'],'readwrite')
      const state = tx.objectStore('state')
      const profile = state.get('local')
      profile.onsuccess = () => {
        profile.result.playbackLog = [{status:'started',word:'synthetic',lang:'ja',
          requestedAt:1700000000000,source:'device speech'}]
        state.put(profile.result,'local')
      }
      tx.objectStore('practice').add({kind:'model',word:['あ','synthetic'],key:'wrong',
        at:1700000000000,method:'Adaptive',ms:1})
      tx.oncomplete=()=>resolve()
      tx.onabort=()=>reject(tx.error)
    }))
    const inconsistent = await stored()
    await page.goto(origin)
    await page.reload()
    await button('raw').waitFor()
    assert.equal(await page.evaluate(()=>ready),false)
    assert.deepEqual(await stored(), inconsistent)
    // A partially written private reference needs the read-only route even
    // when the rest of the profile would normally open without an exception.
    await click('close')
    await page.evaluate(({profile,label}) => new Promise((resolve,reject)=>{
      const tx = db.transaction(['state','practice'],'readwrite')
      profile.course = {events:[],completed:[],overrides:[],ratings:{},
        settings:{threshold:90,maxDays:60,interval:7,retries:1},
        bookPages:[{id:'ref1',unit:'hira/0',label,text:['invalid reference']}]}
      tx.objectStore('state').put(profile,'local')
      tx.objectStore('practice').clear()
      tx.oncomplete=()=>resolve()
      tx.onabort=()=>reject(tx.error)
    }), {profile:after.state.local,label:attack})
    const partial = await stored()
    await page.reload()
    await button('raw').waitFor()
    assert.equal(await page.evaluate(()=>ready),false)
    await click('raw')
    await panel.getByText(/private reference text/).waitFor()
    const archived = JSON.parse(await panel.locator('textarea').inputValue())
    assert.deepEqual(archived.local.course.bookPages,partial.state.local.course.bookPages)
    await click('home')
    await click('saved')
    const counts = panel.getByRole('row',{name:/Private reference pages/}).locator('td')
    assert.deepEqual(await counts.allTextContents(),['Unknown','0'])
    assert.equal(await page.evaluate(() => !!window.executed || !!document.querySelector('img[src=x]')),false)
    await click('discard')
    assert.deepEqual(await stored(),partial)
    assert.deepEqual(errors, [])
  })
