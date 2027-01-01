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
    const mix = page.locator('[data-config=mix]')
    const selfCheck = page.locator('[data-config=selfCheck]')
    async function startLesson(withFreeQuestion) {
      await go('path')
      await go('pack/0')
      await go('unit/0/0')
      await go('start')
      const free = await page.evaluate(() => data.course.session.queue.filter(q=>q.free).length)
      assert.equal(free,withFreeQuestion ? 1 : 0)
      await go('model')
      assert.equal((await grade()).assisted,true)
      assert.equal((await grade()).verified,false)
    }
    async function flagCorrectAnswer() {
      await go('next')
      assert.equal((await current()).skill, 'kana spelling')
      await answer.fill((await current()).answers[0])
      await go('check')
      assert.equal((await grade()).verified,true)
      await go('dispute')
      assert.equal((await grade()).original,'correct')
      assert.equal((await grade()).verified,false)
      assert.equal((await grade()).due,null)
    }
    async function finishEarly() {
      await go('next')
      await go('end')
    }
    await go('options')
    assert.equal(await selfCheck.isChecked(),false)
    await mix.check()
    await startLesson(true)
    assert.equal(await button('selfCheck').count(),0)
    await flagCorrectAnswer()
    await button('selfCheck').waitFor()
    await finishEarly()

    // A personal rating is independent of adding free-response practice.
    await go('options')
    await mix.uncheck()
    await selfCheck.check()
    await startLesson(false)
    await go('selfCheck')
    assert.equal((await grade()).selfChecked, true)
    assert.equal((await grade()).verified, false)
    await flagCorrectAnswer()
    await go('selfCheck')
    const disputed = await grade()
    assert.equal(disputed.original, 'correct')
    assert.equal(disputed.selfChecked, true)
    assert.equal(disputed.verified, false)
    assert.equal(disputed.due, null)
    await finishEarly()

    await go('options')
    await selfCheck.uncheck()
    await mix.check()
    await startLesson(true)
    assert.equal(await button('selfCheck').count(),0)
    await flagCorrectAnswer()
    assert.equal(await button('selfCheck').count(),0)
    assert.equal((await grade()).selfChecked,undefined)
    await finishEarly()
    await go('path')
    await go('timetable')
    await page.getByRole('button',{name:/Start Listen and respond/}).click()
    await button('audio').waitFor()
    const play = () => button('audio').click()
    await play()
    await go('pauseCourse')
    assert.equal(await page.evaluate(() => playing.clip.paused),true)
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
    assert.ok(['recording','packaged speech'].includes(replay.source))

    // Android returns an empty clip for a missing asset. No earlier start
    // or device voice can establish evidence for the next prompt.
    await go('next')
    await page.evaluate(() => {
      window.savedClip = LessonSpeech.clip
      LessonSpeech.clip = () => ''
    })
    await play()
    await page.getByText(/Playback unavailable/).waitFor()
    assert.equal(await page.evaluate(() => data.course.session.plays),0)
    await page.evaluate(() => {
      LessonSpeech.clip = savedClip
      window.playing = null
    })
    await play()
    await page.evaluate(async () => {
      playing.reject(Error('unavailable'))
      await Promise.resolve()
      await nextWrite
    })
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
    console.log('PASS course audio ownership, missing clips, independent free-response and self-check settings')
    assert.deepEqual(errors, [])
  } finally { await context.close(); await browser.close() }
}
main().catch(error => { console.error(error); process.exitCode=1 })
