// Synthetic isolated browser test. Set PLAYWRIGHT_CORE and CHROME.
const {chromium} = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

async function main() {
  const browser = await chromium.launch({executablePath:process.env.CHROME, headless:true})
  const context = await browser.newContext({serviceWorkers:'block'})
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await context.route('**/*', route => {
    const url = new URL(route.request().url())
    if (url.origin !== 'https://audio.invalid') return route.abort()
    const name = decodeURIComponent(url.pathname.slice(1) || 'index.html')
    if (name.includes('..')) return route.abort()
    const file = path.join(__dirname, name)
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return route.abort()
    const type = {html:'text/html',js:'text/javascript',css:'text/css',json:'application/json'}[path.extname(file).slice(1)] || 'application/octet-stream'
    return route.fulfill({contentType:type, body:fs.readFileSync(file)})
  })
  try {
    await page.goto('https://audio.invalid/')
    await page.waitForFunction(() => ready)
    await page.evaluate(async () => {
      window.LessonSpeech = undefined
      window.testUtterance = null
      window.testVoices = []
      // Native utterances reject synthetic voice objects when assigning .voice.
      window.SpeechSynthesisUtterance = class {
        constructor(text) { this.text = text }
      }
      Object.defineProperty(window, 'speechSynthesis', {configurable:true,value:{
        getVoices: () => testVoices,
        speak: utterance => { window.testUtterance = utterance },
        cancel: () => { if (testUtterance) testUtterance.cancelled = true }
      }})
      window.testPlayMode = 'reject'
      window.Audio = class {
        constructor() { window.testClip = this }
        play() { return testPlayMode === 'reject' ? Promise.reject(Error('unavailable')) : new Promise(resolve => { window.resolveAudio = resolve }) }
        pause() { this.paused = true }
      }
      const word = ['おちゃ', 'synthetic tea']
      data.lists.push({name:'Synthetic audio',words:[word]})
      data.selected = data.lists.length - 1
      data.count = 1
      const at = Date.now() - 2 * day
      pending.push({at, key:wordKey(word), word, kind:'spelling', ok:true, ms:1000, method:'Full', repeated:false})
      await save()
      screen='listen'
      render()
    })
    const play = () => page.locator('[data-audio][data-language=ja]').click()
    const act = async action => {
      await page.locator(`[data-act="${action}"]`).first().click()
      await page.waitForFunction(() => !busy)
    }
    const snapshot = () => page.evaluate(() => {
      const word = data.lists[data.selected].words[0], key = wordKey(word)
      const events = log.filter(e => e.key === key)
      const stats = statsFor(events)
      return {events:events.length, pending:pending.length, due:stats.due, lastContact:stats.lastContact,
        repeated:events.filter(e => e.repeated).length, active:stats.active}
    })
    const before = await snapshot()
    assert(before.due > 0 && before.due <= Date.now(), 'fixture starts with an overdue check')
    await play()
    await page.waitForFunction(() => document.querySelector('[data-playing] small')?.textContent.includes('voice'))
    await page.evaluate(() => nextWrite)
    assert.deepEqual(await snapshot(), before, 'failed recording and absent local voice must not change practice or delay its 24-hour check')
    assert.equal(await page.evaluate(() => data.playbackLog.at(-1).status), 'failed')

    // Leaving while the clip is unresolved must invalidate its late completion.
    await page.evaluate(() => { testPlayMode='pending' })
    await play()
    await act('library')
    assert.equal(await page.evaluate(() => testClip.paused), true)
    await page.evaluate(async () => { resolveAudio(); await Promise.resolve(); await nextWrite })
    assert.deepEqual(await snapshot(), before, 'late playback after leaving must not add exposure')
    assert.equal(await page.evaluate(() => data.playbackLog.at(-1).status), 'interrupted')

    // A real local-speech start is exposure; stopping it is still exposure.
    await page.evaluate(() => {
      testPlayMode='reject'
      testVoices=[{lang:'ja-JP',localService:true}]
      screen='listen'; render()
    })
    await play()
    await page.waitForFunction(() => !!testUtterance)
    assert.deepEqual(await snapshot(), before, 'an unstarted speech request must not add exposure')
    assert.equal(await page.evaluate(() => data.playbackLog.at(-1).status), 'requested')
    await page.evaluate(async () => { testUtterance.onstart?.(); await nextWrite })
    const after = await snapshot()
    assert.equal(after.events, before.events + 1, 'started speech counts once')
    assert.equal(after.repeated, before.repeated + 1, 'exposure marks repeated study')
    assert(after.due >= after.lastContact + 86400000, 'exposure delays next independent check by 24 hours')
    assert.equal(after.active, before.active, 'audio exposure adds no scored study time')
    assert.equal(await page.evaluate(() => data.playbackLog.at(-1).status), 'started')
    await act('library')
    assert.equal(await page.evaluate(() => testUtterance.cancelled), true)
    await page.evaluate(async () => { testUtterance.onend?.(); await nextWrite })
    assert.deepEqual(await snapshot(), after, 'late end after interruption must not add a second contact')
    assert.equal(await page.evaluate(() => data.playbackLog.at(-1).status), 'interrupted')

    // An utterance that completes normally records one completed exposure.
    await page.evaluate(() => { testUtterance=null; screen='listen'; render() })
    await play()
    await page.waitForFunction(() => !!testUtterance)
    await page.evaluate(async () => { testUtterance.onstart?.(); testUtterance.onend?.(); await nextWrite })
    assert.equal((await snapshot()).events, after.events + 1)
    assert.equal(await page.evaluate(() => data.playbackLog.at(-1).status), 'completed')

    // A failed prompt must leave the answer editable and the exercise unscored.
    await page.evaluate(() => {
      testVoices=[]
      start()
      render()
    })
    await act('card')
    const entry = page.locator('#entry')
    await entry.fill('synthetic')
    const count = (await snapshot()).events
    await play()
    await page.waitForFunction(() => data.playbackLog.at(-1).status === 'failed')
    assert.equal(await entry.inputValue(), 'synthetic')
    assert.equal((await snapshot()).events, count)
    await page.evaluate(() => { testPlayMode='pending' })
    await play()
    await act('pause')
    await page.evaluate(async () => { resolveAudio(); await Promise.resolve(); await nextWrite })
    await act('resume')
    assert.equal(await entry.inputValue(), 'synthetic')
    assert.equal((await snapshot()).events, count)
    await entry.fill('synthetic tea')
    await act('checkPractice')
    assert.equal(await page.evaluate(() => log.at(-1).ok && log.at(-1).plays.length), 0)
    await act('pause')
    page.once('dialog', dialog => dialog.accept())
    await act('stop')
    assert.equal(await page.evaluate(() => data.run), null)

    // An unstudied recording creates one preview only when playback starts.
    await page.evaluate(() => {
      data.lists.push({name:'Synthetic preview',words:[['みず','synthetic water']]})
      data.selected = data.lists.length - 1
      testPlayMode='pending'
      screen='listen'
      render()
    })
    await play()
    assert.equal(await page.evaluate(() => data.previews.length), 0)
    await page.evaluate(async () => { resolveAudio(); await Promise.resolve(); await nextWrite })
    const preview = await page.evaluate(() => data.previews)
    assert.equal(preview.length, 1)
    assert.equal(await page.evaluate(() => data.playbackLog.at(-1).source), 'recording')
    await act('library')
    await page.evaluate(async () => { testClip.onended(); await nextWrite })

    // A restart closes a pending request, including in an immediate backup.
    await act('listen-' + await page.evaluate(() => data.selected))
    await play()
    await page.evaluate(() => nextWrite)
    const history = await page.evaluate(() => data.playbackLog)
    assert.equal(history.at(-1).status, 'requested')
    assert.equal(history.at(-2).status, 'interrupted')
    await page.reload()
    await page.waitForFunction(() => ready)
    const recovered = await page.evaluate(() => data.playbackLog)
    assert.deepEqual(recovered.slice(0,-1), history.slice(0,-1))
    assert.equal(recovered.at(-1).status, 'interrupted')
    assert.deepEqual(await page.evaluate(() => data.previews), preview)
    await page.evaluate(async () => { await nextWrite; await Recovery.open(db,data,log) })
    await page.locator('[data-do=export]').click()
    const backup = JSON.parse(await page.locator('dialog textarea[readonly]').inputValue())
    assert.deepEqual(backup.local.previews, preview)
    assert.deepEqual(backup.local.playbackLog, recovered)
    assert.equal(backup.practice.length, count + 1)
    assert.deepEqual(errors, [])
    console.log('Synthetic word playback, 24-hour timing, practice input, exit and backup checks passed.')
  } finally { await context.close(); await browser.close() }
}
main().catch(error => { console.error(error); process.exitCode = 1 })
