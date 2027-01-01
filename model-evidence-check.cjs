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
    page.setDefaultTimeout(5000)
    page.on('dialog', d => d.accept())
    await page.waitForFunction(() => ready && window.Study)
    await page.evaluate(() => {
      window.LessonSpeech = {
        clip:name => name,
        stop:()=>{},
        say:(text,lang,id) => {
          window.playing = {
            resolve:() => Study.speechStarted(id),
            reject:() => voiceError(id)
          }
        }
      }
      window.Audio = class {
        play() { return new Promise((resolve,reject) => { window.playing = {resolve,reject,clip:this} }) }
        pause() { this.paused = true }
      }
    })
    const button = action => page.locator('[data-path="'+action+'"]').first()
    const go = async action => {
      const main = await page.locator('main').elementHandle()
      await button(action).click()
      await page.waitForFunction(el => !el.isConnected, main)
    }
    const answer = page.locator('#courseAnswer')
    const current = () => page.evaluate(() => {
      const s = data.course.session
      return s.queue[s.pos]
    })
    const grade = () => page.evaluate(() => data.course.events.at(-1))
    await page.locator('[data-act=course]').click()
    await go('options')
    await page.locator('[data-config=mix]').check()
    await go('path')
    await go('pack/0')
    await go('unit/0/0')
    await go('start')
    await go('model')
    assert.equal((await grade()).assisted, true)
    await go('selfCheck')
    assert.equal((await grade()).selfChecked, true)
    assert.equal((await grade()).verified, false)
    await go('next')
    assert.equal((await current()).skill, 'kana spelling')
    await answer.fill((await current()).answers[0])
    await go('check')
    assert.equal((await grade()).verified,true)
    await go('dispute')
    await go('selfCheck')
    const disputed = await grade()
    assert.equal(disputed.original, 'correct')
    assert.equal(disputed.selfChecked, true)
    assert.equal(disputed.verified, false)
    assert.equal(disputed.due, null)
    await go('next')
    await go('end')
    await go('path')
    await go('timetable')
    await page.getByRole('button',{name:/Start Listen and respond/}).click()
    await button('audio').waitFor()
    const play = () => button('audio').click()
    await play()
    await go('pauseCourse')
    await page.evaluate(async () => { playing.resolve(); await nextWrite })
    assert.equal(await page.evaluate(() => data.course.session.plays),0)
    await page.locator('[data-act=course]').click()
    await play()
    await page.evaluate(async () => { playing.resolve(); await Promise.resolve(); await nextWrite })
    assert.equal(await page.evaluate(() => data.course.session.plays),1)
    await play()
    await page.evaluate(async () => { playing.reject(Error('unavailable')); await Promise.resolve(); await nextWrite })
    await page.getByText(/Replay unavailable/).waitFor()
    const respond = async () => {
      const q = await current()
      if (q.choices) await go('answer/'+q.choices.indexOf(q.answers[0]))
      else {
        await answer.fill(q.answers[0])
        await go('check')
      }
      return grade()
    }
    const replay = await respond()
    assert.equal(replay.plays, 1)
    assert.equal(replay.verdict, 'correct')
    assert.equal(replay.verified, true)
    assert.equal(replay.skill, 'listening')
    assert.equal(replay.assisted, false)
    assert.notEqual(replay.source, 'text')

    // A failure with no confirmed start cannot supply listening evidence.
    await go('next')
    await play()
    await page.evaluate(() => { playing.reject(Error('unavailable')) })
    await page.getByText(/Playback unavailable/).waitFor()
    const failed = await respond()
    assert.equal(failed.plays, 0)
    assert.equal(failed.verified, false)

    // Reading the transcript while playback is pending is assisted reading.
    await go('next')
    await play()
    await go('showText')
    await page.evaluate(async () => { playing.resolve(); await nextWrite })
    const read = await respond()
    assert.equal(read.skill, 'reading')
    assert.equal(read.assisted, true)
    assert.equal(read.plays, 0)
    assert.equal(read.source, 'transcript')
    console.log('PASS course listening evidence, cancellation, assisted models and personal ratings')
    assert.deepEqual(errors, [])
  } finally { await context.close(); await browser.close() }
}
main().catch(error => { console.error(error); process.exitCode=1 })
