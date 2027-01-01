// Synthetic Study journey. Set PLAYWRIGHT_CORE and CHROME as in integrated-check.cjs.
const assert = require('node:assert/strict')
const path = require('node:path')
const {chromium} = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')
const origin = 'https://study-path.invalid'
const start = Date.UTC(2026, 0, 10, 12)
const week = 7 * 86400000

async function run(page) {
  const errors = []
  page.on('pageerror', err => errors.push(err.message))
  page.setDefaultTimeout(7000)
  await page.route('**/*', route => {
    const url = new URL(route.request().url())
    const asset = url.pathname === '/' ? 'index.html' : url.pathname.slice(1)
    if (url.origin !== origin || !/^(?:index\.html|[\w-]+\.(?:js|css|webmanifest)|(?:icons|audio(?:\/lesson)?)\/[\w-]+\.(?:png|svg|mp3))$/.test(asset))
      return route.abort()
    return route.fulfill({path:path.join(__dirname,asset)})
  })
  const button = action => page.locator((['report','path'].includes(action) ? '.tabs ' : '')+'[data-path="'+action+'"]')
  async function go(action) {
    const previous = await page.locator('main').elementHandle()
    await button(action).click()
    await page.waitForFunction(node => !node.isConnected, previous)
    assert.deepEqual(errors, [], action)
  }
  async function open(time) {
    if (time) await page.clock.setFixedTime(time)
    if (page.url()==='about:blank') await page.goto(origin)
    else await page.reload()
    await page.locator('[data-act="course"]').click()
    await button('tools').waitFor()
    assert.deepEqual(errors, [])
  }
  await open(start)
  // Use the public lesson bank for expected answers, never the active queue or grader.
  const packs = await page.evaluate(() => [...Kana.charts,...Course])
  const ids = ['hira','kata','lesson-1','lesson-2','lesson-3','advanced-1','advanced-2','advanced-3']
  const reserved = []
  const history = []
  const normalize = text => text.trim().replace(/\s+/g,' ')
  async function attempt(q, followup=false) {
    assert.equal(normalize(await page.locator('.task').innerText()), normalize(q.prompt), q.key)
    const oral = q.skill==='speaking'
    if (oral) {
      await go('model')
    } else {
      if (q.skill==='listening') {
        await button('audio').click()
        await page.locator('#soundNote').filter({hasText:/Downloaded synthetic example|Course recording/}).waitFor()
      }
      if (q.choices) {
        const choices = await page.locator('.choices button').allInnerTexts()
        const index = choices.findIndex(text => q.answers.includes(text))
        assert.notEqual(index, -1, q.key+' has no correct choice')
        await go('answer/'+index)
      } else {
        await page.locator('#courseAnswer').fill(q.answers[0])
        await go('check')
      }
    }
    const feedback = page.locator('.chart[role="status"]')
    assert.equal(await feedback.locator('h2').innerText(), oral ? 'Compare your response' : 'Correct', q.key)
    assert(normalize(await feedback.innerText()).includes(normalize(q.feedback)), q.key+' missing feedback')
    const event = await page.evaluate(() => data.course.events.at(-1))
    assert.equal(event.key, q.key)
    assert.equal(event.verified, !oral, q.key)
    assert.equal(!!event.followup, followup, q.key)
    assert.equal(event.delayed, followup, q.key)
    if (q.skill==='listening') assert.equal(event.plays, 1)
    history.push(event.key)
    await go('next')
  }
  async function verifySaved(keys, kind) {
    await open()
    const saved = await page.evaluate(() => ({
      events:data.course.events.map(e=>e.key), completed:data.course.completed,
      last:data.course.last, active:!!data.course.session
    }))
    assert.deepEqual(saved.events,history)
    assert.equal(saved.active,false)
    assert.equal(saved.last.kind,kind)
    assert.deepEqual(saved.last.results.map(e=>e.key),keys)
    return saved
  }
  for (const id of ids) {
    const i = packs.findIndex(pack => pack.id===id)
    assert.notEqual(i,-1,id)
    const pack = packs[i], unit=pack.units[0]
    const questions=unit.questions.map((q,j)=>({...q,key:id+'/0/'+j}))
    const practice=questions.filter(q=>!/^Delayed\b/i.test(q.prompt))
    const delayed=questions.filter(q=>/^Delayed\b/i.test(q.prompt))
    if (['hira','kata'].includes(id)) {
      assert.deepEqual([...new Set(practice.map(q=>q.skill))].sort(), ['kana reading','kana spelling'])
    } else {
      assert.deepEqual([...new Set(practice.map(q=>q.skill))].sort(), ['grammar','listening','practice','reading','speaking','writing'])
      assert.equal(delayed.length,1)
    }
    reserved.push(...delayed)
    assert.equal(await button('pack/'+i).locator('strong').innerText(), pack.title)
    await go('pack/'+i)
    await go('unit/'+i+'/0')
    await page.getByRole('heading',{name:unit.title,exact:true}).waitFor()
    await go('start')
    for (const q of practice) await attempt(q)
    await page.getByRole('heading',{name:'Section completed',exact:true}).waitFor()
    const saved=await verifySaved(practice.map(q=>q.key),'Lesson')
    assert(saved.completed.includes(id+'/0'),id)
    await go('pack/'+i)
    assert.match(await button('unit/'+i+'/0').innerText(), /Completed/)
    await go('path')
    console.log('PASS',id,practice.length,'tasks and completion after reload')
  }
  await open(start+week-1)
  await go('report')
  await page.getByRole('heading',{name:'Seven-day follow-up',exact:true}).waitFor()
  assert.equal(await button('followup').count(),0)
  await open(start+week)
  await go('report')
  assert.equal(await button('followup').innerText(),'Start '+reserved.length+' new checks')
  await go('followup')
  const remaining=new Map(reserved.map(q=>[normalize(q.prompt),q]))
  const keys=[]
  for (let n=0;n<reserved.length;n++) {
    const prompt=normalize(await page.locator('.task').innerText())
    const q=remaining.get(prompt)
    assert(q,'Unexpected or repeated follow-up: '+prompt)
    remaining.delete(prompt)
    await attempt(q,true)
    keys.push(q.key)
  }
  await page.getByRole('heading',{name:'Practice summary',exact:true}).waitFor()
  const saved=await verifySaved(keys,'Seven-day follow-up')
  assert(saved.last.results.every(e=>e.followup && e.verified && e.delayed && e.verdict==='correct'))
  await go('report')
  assert.equal(await button('followup').count(),0)
  assert.deepEqual(errors,[])
  console.log('PASS',reserved.length,'fresh seven-day checks, persisted once')
}

async function main() {
  const browser=await chromium.launch({executablePath:process.env.CHROME})
  try {
    const page=await browser.newPage({serviceWorkers:'block',viewport:{width:390,height:844}})
    await run(page)
  } finally {
    await browser.close()
  }
}
main().catch(error=>{ console.error(error); process.exitCode=1 })
