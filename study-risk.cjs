// Run with Node, PLAYWRIGHT_CORE and CHROME. --html emits a standalone report
// on stdout. --match=substring selects a subset of checks. Each scenario gets
// a disposable context. Only packaged files can be served, even during restarts.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const {chromium} = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')

const origin = 'https://study-risk.invalid'
const epoch = Date.UTC(2026, 0, 10, 12)
const day = 86400000
const cases = []
const test = (name, run) => cases.push({name, run})

// Retain one version of each asset across reloads while other files are being edited.
const assets = new Map()
const types = {html:'text/html', js:'text/javascript', css:'text/css',
  webmanifest:'application/manifest+json', svg:'image/svg+xml', png:'image/png'}
function localOnly(route) {
  const url = new URL(route.request().url())
  const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1)
  if (url.origin !== origin || !/^(index\.html|[\w-]+\.(js|css|webmanifest)|icons\/[\w-]+\.(svg|png))$/.test(file)) {
    return route.abort()
  }
  if (!assets.has(file)) assets.set(file, fs.readFileSync(path.join(__dirname, file)))
  return route.fulfill({body:assets.get(file), contentType:types[file.split('.').pop()]})
}

async function launchPage(context, now = epoch) {
  const page = await context.newPage()
  await page.clock.setFixedTime(now)
  await page.goto(origin)
  await page.waitForFunction(() => ready && window.Study)
  const button = id => page.locator((['path','tools','options','report','assess'].includes(id) ? '.tabs ' : '') +
    'button[data-path="' + id + '"]')
  const answer = page.getByRole('textbox', {name:'Answer', exact:true})
  async function click(control) {
    const main = await page.locator('main').elementHandle()
    await control.click()
    await main.waitForElementState('hidden')
    await main.dispose()
    await page.waitForFunction(() => !busy)
  }
  const go = id => click(button(id))
  async function open() {
    await click(page.locator('[data-act="course"]'))
    await button('tools').waitFor()
  }
  async function start(pack = 0, unit = 0, action = 'start') {
    await go('pack/' + pack)
    await go('unit/' + pack + '/' + unit)
    await go(action)
  }
  async function check(input) {
    await answer.fill(input)
    await go('check')
  }
  async function restart(time = now) {
    await page.close()
    return launchPage(context, time)
  }
  const course = () => page.evaluate(() => data.course)
  return {page, answer, button, click, go, open, start, check, restart, course}
}

test('flagging a resumed placement preserves the intervening lesson', async app => {
  await app.open()
  await app.go('assess')
  await app.go('short')
  await app.check('a')
  await app.go('pauseCourse')
  await app.open()
  await app.start(0, 1)
  await app.check('ka')
  await app.go('next')
  await app.go('end')
  const before = (await app.course()).events
  assert.deepEqual(before.map(e => e.input), ['a','ka'])
  const resumed = await app.restart()
  await resumed.open()
  await resumed.go('resumeCheck')
  await resumed.go('dispute')
  const after = (await (await resumed.restart()).course()).events
  assert.deepEqual(after.map(e => [e.input,e.verified]), [['a',false],['ka',true]])
  assert.deepEqual(after[1], before[1])
})

test('a second edit after Save and close survives another restart', async app => {
  await app.open()
  await app.start()
  await app.answer.fill('first')
  await app.go('pauseCourse')
  const resumed = await app.restart()
  await resumed.open()
  assert.equal(await resumed.answer.inputValue(), 'first')
  await resumed.answer.fill('updated')
  // Even a graceful pagehide must cover the resumed prompt.
  await resumed.page.evaluate(async () => {
    window.dispatchEvent(new PageTransitionEvent('pagehide'))
    await nextWrite
  })
  const reopened = await resumed.restart()
  await reopened.open()
  assert.equal(await reopened.answer.inputValue(), 'updated')
  assert.equal((await reopened.course()).events.length, 0)
})

test('starting another placement cannot silently overwrite the paused draft', async app => {
  await app.open()
  await app.go('assess')
  await app.go('short')
  await app.answer.fill('saved assessment')
  await app.go('pauseCourse')
  await app.open()
  await app.go('assess')
  const prompt = app.button('short')
  if (await prompt.isVisible() && await prompt.isEnabled()) {
    // Decline an explicit replacement if one is offered.
    app.page.removeAllListeners('dialog')
    app.page.on('dialog', dialog => dialog.dismiss())
    await prompt.click()
    await app.page.evaluate(async () => { await nextWrite })
    if (await app.button('pauseCourse').isVisible()) await app.go('pauseCourse')
  }
  const saved = await (await app.restart()).course()
  assert.ok([saved.assessment, saved.session].some(s => s?.draft === 'saved assessment'),
    'the first paused placement draft disappeared without consent')
})

test('typed draft reaches device storage before any unload event', async app => {
  await app.open()
  await app.start()
  await app.answer.fill('synthetic draft')
  await app.page.waitForFunction(async () => {
    await nextWrite
    return new Promise((resolve,reject) => {
      const read = db.transaction('state').objectStore('state').get('local')
      read.onsuccess = () => resolve(read.result.course.session.draft === 'synthetic draft')
      read.onerror = () => reject(read.error)
    })
  }, null, {polling:200, timeout:5000})
})

test('Save and close excludes the time away from active study', async app => {
  await app.open()
  await app.start()
  await app.page.clock.setFixedTime(epoch + 2000)
  await app.go('pauseCourse')
  const later = await app.restart(epoch + day)
  await later.open()
  await later.page.clock.setFixedTime(epoch + day + 3000)
  await later.check('a')
  assert.equal((await later.course()).events[0].ms, 5000)
})

test('a skipped listening prompt stays skipped without playback', async app => {
  await app.open()
  await app.start(2)
  await app.check('in the evening')
  await app.go('next')
  await app.check('こんにちは')
  await app.go('next')
  await app.go('pass')
  const event = (await app.course()).events.at(-1)
  assert.equal(event.skill, 'listening')
  assert.equal(event.verdict, 'skipped')
  assert.equal(event.verified, false)
})

test('a failed audio request cannot earn a listening score', async app => {
  await app.page.evaluate(() => {
    HTMLMediaElement.prototype.play = () => Promise.reject(new Error('synthetic playback failure'))
    nativeReadings.set('おやすみなさい。', 'synthetic')
  })
  await app.open()
  await app.start(2)
  for (const input of ['evening','こんにちは']) {
    await app.check(input)
    await app.go('next')
  }
  await app.button('audio').click()
  await app.page.getByText(/Playback unavailable/).waitFor()
  await app.check('sleep')
  const events = (await app.course()).events
  assert.equal(events.filter(e => e.skill === 'listening' && e.verified).length, 0,
    'play() rejected but a listening grade was saved')
})

test('a due recognition check can be opened and cleared after restart', async app => {
  await app.open()
  await app.start()
  await app.go('pass')
  await app.go('next')
  await app.page.getByLabel('Answer method').selectOption('avoid')
  await app.click(app.page.getByRole('button', {name:'あ',exact:true}))
  await app.go('next')
  await app.go('end')
  const recognition = (await app.course()).events.at(-1)
  assert.equal(recognition.skill, 'recognition')
  assert.equal(recognition.verdict, 'correct')
  const later = await app.restart(epoch + 8 * day)
  await later.open()
  if (!await later.button('due').count()) {
    assert.equal(recognition.due, null, 'scheduled recognition check disappeared')
    return
  }
  await later.go('due')
  const session = (await later.course()).session
  assert.ok(session, 'Review advertised ' + recognition.key + ' but built an empty queue')
  if (await later.answer.isVisible()) await later.check('あ')
  else await later.click(later.page.getByRole('button', {name:'あ',exact:true}))
  await later.go('next')
  const reviewed = (await later.course()).events.at(-1)
  assert.equal(reviewed.verdict, 'correct')
  await later.go('path')
  assert.equal(await later.button('due').count(), 0,
    'answering ' + reviewed.key + ' left ' + recognition.key + ' due')
})

test('a valid alternate keyboard reading counts as correct', async app => {
  await app.open()
  await app.start(0, 2)
  for (const input of ['sa','さ']) {
    await app.check(input)
    await app.go('next')
  }
  assert.match(await app.page.locator('.task').innerText(), /し/)
  assert.equal(await app.page.evaluate(() => fromRomaji('si')), 'し')
  await app.check('si')
  assert.equal((await app.course()).events.at(-1).verdict, 'correct')
})

test('a different vowel is an objective miss and does not vanish from accuracy', async app => {
  await app.open()
  await app.start()
  await app.check('i')
  const event = (await app.course()).events.at(-1)
  assert.equal(event.verdict, 'incorrect')
  assert.equal(event.verified, true)
  assert.equal(event.due, epoch + day)
})

test('a perfect loanword test out earns completion after restart', async app => {
  await app.open()
  await app.start(1, 27, 'testout')
  for (const q of (await app.course()).session.queue) {
    if (q.skill === 'kana spelling') await app.check('ケーキ')
    else await app.click(app.page.getByRole('button', {name:'ti',exact:true}))
    await app.go('next')
  }
  const saved = await (await app.restart()).course()
  assert.deepEqual(saved.events.map(e => [e.verdict,e.verified,e.assisted]),
    [['correct',true,false],['correct',true,false]])
  assert.ok(saved.completed.includes('kata/27'), '2/2 independent answers left Loanwords open')
})

test('a spelling test cannot be passed by changing all spelling prompts to recognition', async app => {
  await app.open()
  await app.start(0, 7, 'testout')
  const keys = {や:'ya', ゆ:'yu', よ:'yo'}
  for (const q of (await app.course()).session.queue) {
    if (q.skill === 'kana reading') {
      await app.check(keys[q.audio])
    } else {
      const mode = app.page.getByLabel('Answer method')
      if (await mode.locator('option[value="avoid"]:enabled').count()) {
        await mode.selectOption('avoid')
      }
      if (await app.answer.count()) return // the test requires production
      const symbol = Object.keys(keys).find(k => q.prompt.includes('“' + keys[k] + '”'))
      assert.ok(symbol, q.prompt)
      await app.click(app.page.getByRole('button', {name:symbol, exact:true}))
    }
    await app.go('next')
  }
  const saved = await app.course()
  assert.equal(saved.events.filter(e => e.skill === 'kana spelling').length, 0)
  assert.ok(!saved.completed.includes('hira/7'), 'section passed with zero spelling attempts')
})

test('abandoning a lesson retains the grade without awarding completion', async app => {
  await app.open()
  await app.start()
  await app.check('Ａ')
  await app.go('next')
  await app.answer.fill('unsubmitted')
  await app.go('end')
  const saved = await (await app.restart()).course()
  assert.equal(saved.session, null)
  assert.deepEqual(saved.completed, [])
  assert.deepEqual(saved.events.map(e => [e.input,e.verdict]), [['Ａ','correct']])
})

test('the first recall is due exactly one day later and doubles after success', async app => {
  await app.open()
  await app.start()
  await app.check('a')
  await app.go('next')
  await app.go('end')
  const early = await app.restart(epoch + day - 1)
  await early.open()
  assert.equal(await early.button('due').count(), 0)
  const due = await early.restart(epoch + day)
  await due.open()
  await due.go('due')
  await due.check('a')
  const event = (await due.course()).events.at(-1)
  assert.equal(event.due, epoch + 3 * day)
  assert.equal(event.delayed, false, 'one day is below the seven-day evidence threshold')
})

test('a stale tab reports a storage conflict and cannot erase the saved answer', async (app, context) => {
  await app.open()
  await app.start()
  const stale = await launchPage(context)
  await stale.open()
  await app.check('a')
  await stale.button('pass').click()
  await stale.page.getByRole('alert').filter({hasText:/another tab/i}).waitFor()
  const saved = await (await app.restart()).course()
  assert.deepEqual(saved.events.map(e => e.input), ['a'])
})

test('denied IndexedDB access produces an accessible error at startup', async (app, context) => {
  const blocked = await context.newPage()
  await blocked.addInitScript(() => {
    IDBFactory.prototype.open = () => { throw new DOMException('Storage blocked', 'SecurityError') }
  })
  await blocked.goto(origin)
  const alert = blocked.getByRole('alert')
  assert.equal(await alert.count(), 1, await blocked.locator('#app').innerText())
  assert.match(await alert.innerText(), /stor|sav|device/i)
  assert.equal(await blocked.locator('[data-act="course"]').count(), 0)
})

// Emit only the test outcomes. Never embed responses from the learner profile.
function report(rows) {
  const failures = rows.filter(row => row.error)
  const summary = (rows.length - failures.length) + ' passed, ' + failures.length + ' failed'
  if (failures.length) process.exitCode = 1
  if (!process.argv.includes('--html')) return console.log(summary)
  const escape = value => value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
  console.log(`<!doctype html><html lang="en"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>Offline study checks</title>
    <style>
      body{margin:2rem auto;max-width:46rem;padding:0 1rem;background:#fff9e9;color:#232c33;font:1rem/1.5 system-ui}
      li{border-top:1px solid #c7bfae;padding:.8rem 0}strong{color:#196245}
      summary{cursor:pointer}summary strong{color:#99351e}summary:focus-visible{outline:3px solid #224c99}
      pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#fff;padding:1rem}
    </style><main><h1>Offline study checks</h1><p>${summary}</p><ol>
    ${rows.map(({name,error}) => error ?
      '<li><details><summary><strong>Failed</strong> · ' + escape(name) +
        '</summary><pre>' + escape(error) + '</pre></details></li>' :
      '<li><strong>Passed</strong> · ' + escape(name) + '</li>').join('\n')}
    </ol></main></html>`)
}

async function main() {
  const match = process.argv.find(arg => arg.startsWith('--match='))?.slice(8) || ''
  const selected = cases.filter(test => test.name.includes(match))
  assert.ok(selected.length, 'No matching checks')
  const browser = await chromium.launch({executablePath:process.env.CHROME, headless:true})
  const results = []
  const errors = new Set()
  function result(name, error) {
    results.push({name, error})
    if (!process.argv.includes('--html')) console.log(error ? 'FAIL' : 'PASS', name, error || '')
  }
  try {
    for (const {name,run} of selected) {
      const context = await browser.newContext({
        serviceWorkers:'block', offline:true, viewport:{width:390,height:844}
      })
      context.setDefaultTimeout(15000)
      context.on('page', page => {
        page.on('pageerror', error => errors.add(error.stack || error.message))
        page.on('dialog', dialog => dialog.accept())
      })
      await context.route('**/*', localOnly)
      try {
        await run(await launchPage(context), context)
        result(name)
      } catch (error) {
        result(name, error.message.replace(/\x1b\[[0-9;]*m/g, '').slice(0,800))
      } finally {
        await context.close()
      }
    }
  } finally {
    await browser.close()
  }
  result('no uncaught browser errors', [...errors].join('\n'))
  report(results)
}
main().catch(error => {
  console.error(error)
  process.exitCode = 1
})
