// Isolated browser check. Supply PLAYWRIGHT_CORE and CHROME as in course-path.cjs.
const assert = require('node:assert/strict')
const path = require('node:path')
const {chromium} = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')

const origin = 'https://independent-forms.invalid'
const start = Date.UTC(2026, 2, 1, 12)
const unit = 'lesson-2/0'
const answers = {reading:'200', grammar:'あれ', practice:'500 yen'}
const cues = {reading:'にひゃくえん', grammar:'じてんしゃ', practice:'three parcels'}

async function run(page) {
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.setDefaultTimeout(6000)
  await page.route('**/*', route => {
    const url = new URL(route.request().url())
    const asset = url.pathname === '/' ? 'index.html' : url.pathname.slice(1)
    if (url.origin !== origin || !/^(?:index\.html|[\w-]+\.(?:js|css|webmanifest)|icons\/[\w-]+\.(?:png|svg))$/.test(asset))
      return route.abort()
    return route.fulfill({path:path.join(__dirname,asset)})
  })
  const button = id => page.locator('[data-path="'+id+'"]')
  async function go(action) {
    const previous = await page.locator('main').elementHandle()
    await button(action).click()
    await page.waitForFunction(node => !node.isConnected, previous)
    assert.deepEqual(errors, [], action)
  }
  async function open() {
    if (page.url()==='about:blank') await page.goto(origin)
    else await page.reload()
    await page.locator('[data-act="course"]').click()
    await button('tools').waitFor()
    assert.deepEqual(errors, [])
  }
  await page.clock.setFixedTime(start)
  await open()
  const pack = await page.evaluate(() => [...Kana.charts,...Course].findIndex(p => p.id==='lesson-2'))
  assert.notEqual(pack,-1)
  const originals = await page.evaluate(() => Course.find(p => p.id==='lesson-2').units[0].questions)
  const original = skill => originals.find(q => q.skill===skill)
  const key = skill => unit+'/'+originals.findIndex(q => q.skill===skill)
  const prompt = () => page.locator('.task').innerText()
  const events = () => page.evaluate(() => data.course.events)
  const observed = new Map()
  async function testOut(repeat) {
    await go('pack/'+pack)
    await go('unit/'+pack+'/0')
    await go('testout')
    const seen = new Set()
    for (let i=0; i<4; i++) {
      assert.equal(await page.locator('main h1').innerText(), 'Independent check')
      const cue = await prompt()
      assert(!/^Delayed/i.test(cue))
      const skill = Object.keys(cues).find(k => cue.includes(cues[k]))
      if (!skill) {
        // Listening retains its original question and recording.
        assert.equal(cue,original('listening').prompt)
        await go('pass')
      } else {
        assert(!seen.has(skill))
        seen.add(skill)
        assert(!originals.some(q => q.prompt===cue))
        assert.equal(await page.locator('.chart[role="status"]').count(), 0)
        if (!repeat && seen.size===1) {
          const choices = await page.locator('.choices button').allInnerTexts()
          await go('pauseCourse')
          await open()
          assert.equal(await prompt(), cue)
          assert.equal(await page.locator('main h1').innerText(), 'Independent check')
          assert.deepEqual(await page.locator('.choices button').allInnerTexts(), choices)
        }
        if (skill==='grammar' || skill==='practice') {
          const choices = await page.locator('.choices button').allInnerTexts()
          const index = choices.indexOf(answers[skill])
          assert.notEqual(index,-1)
          assert.equal(choices.filter(c=>c===answers[skill]).length,1)
          await go('answer/'+index)
        } else {
          await page.locator('#courseAnswer').fill(answers[skill])
          await go('check')
        }
        const feedback=page.locator('.chart[role="status"]')
        const nextInQueue = await page.evaluate(()=>data.course.session.pos+1<data.course.session.queue.length)
        assert.equal(await feedback.locator('h2').innerText(),nextInQueue?'Response saved':'Correct')
        if(nextInQueue){
          assert.equal(await feedback.locator('strong').count(),0,'no answer leak between independent prompts')
          assert.equal(await page.locator('[data-path="modelAudio"]').count(),0,'no model audio before independent checks end')
          assert.equal(await page.locator('[data-path="selfCheck"]').count(),0)
          for (const answer of Object.values(answers))
            assert.ok(!(await feedback.innerText()).includes(answer))
        }
        const event = (await events()).at(-1)
        assert.equal(event.skill,skill)
        assert.deepEqual(event.reference,[answers[skill]])
        assert.equal(event.key,key(skill))
        assert.equal(event.formId,'v1/'+key(skill))
        assert.equal(event.freshForm,!repeat)
        assert.equal(event.transfer,!repeat)
        assert.equal(event.prompt,cue)
        assert.equal(event.kind,'Test out')
        assert(event.verified && !event.assisted && event.due>start)
        if (repeat) assert.equal(event.formId,observed.get(skill).formId)
        observed.set(skill,event)
      }
      await go('next')
    }
    assert.equal(seen.size,3)
    assert.equal(await page.getByRole('heading',{name:'Review your answers'}).count(),1)
    for(const ev of observed.values()){
      assert.equal(ev.verdict,'correct')
      assert(ev.reference?.length>0&&ev.explanation?.trim())
      assert((await page.locator('main').textContent()).includes(ev.explanation))
    }
    await open()
    const saved = await events()
    for (const event of observed.values()) assert.deepEqual(saved.findLast(e=>e.key===event.key),event)
  }

  await testOut(false)
  await testOut(true)
  await page.clock.setFixedTime(Math.max(...Array.from(observed.values(), e=>e.due)))
  await open()
  await page.locator('.tabs [data-path="report"]').click()
  await go('due')
  for (let i=0; i<3; i++) {
    const cue = await prompt()
    const skill = [...observed.keys()].find(name => original(name).prompt===cue)
    assert(skill, 'Unexpected review cue '+cue)
    if (skill==='grammar' || skill==='practice') {
      const choices = await page.locator('.choices button').allInnerTexts()
      const index = choices.indexOf(original(skill).answers[0])
      assert.notEqual(index,-1)
      await go('answer/'+index)
    } else {
      await page.locator('#courseAnswer').fill(original(skill).answers[0])
      await go('check')
    }
    const review = (await events()).at(-1)
    assert.equal(review.kind,'Delayed review')
    assert.equal(review.key,observed.get(skill).key)
    assert.equal(review.verdict,'correct')
    assert(!review.formId)
    observed.delete(skill)
    await go('next')
  }
  assert.equal(observed.size,0)
  await open()
  assert.equal((await events()).filter(e=>e.formId).length,6)
  assert.deepEqual(errors,[])
  console.log('PASS independent Lesson 2 prompts, saved forms, repeat exposure and shared review keys')
}

async function main() {
  const browser = await chromium.launch({executablePath:process.env.CHROME})
  try {
    const page = await browser.newPage({serviceWorkers:'block', viewport:{width:390,height:844}})
    await run(page)
  } finally {
    await browser.close()
  }
}
main().catch(error => { console.error(error); process.exitCode=1 })
