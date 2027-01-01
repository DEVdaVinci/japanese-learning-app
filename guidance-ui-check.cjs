// Isolated course and IndexedDB. Use CHROME and PLAYWRIGHT_CORE as in course-path.cjs.
const assert = require('node:assert/strict')
const path = require('node:path')
const {chromium} = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')

async function run(page) {
  const errors = []
  const origin = 'https://guidance.invalid'
  page.on('pageerror', error => errors.push(error.message))
  page.setDefaultTimeout(7000)
  await page.route('**/*', route => {
    const url = new URL(route.request().url())
    const asset = url.pathname === '/' ? 'index.html' : url.pathname.slice(1)
    if (url.origin !== origin || !/^(?:index\.html|[\w-]+\.(?:js|css|webmanifest)|icons\/[\w-]+\.(?:png|svg))$/.test(asset))
      return route.abort()
    return route.fulfill({path:path.join(__dirname,asset)})
  })
  const go = async action => {
    const main = await page.locator('main').elementHandle()
    await page.locator('[data-path="'+action+'"]').first().click()
    await page.waitForFunction(node => !node.isConnected, main)
    assert.deepEqual(errors,[],action)
  }
  async function openCourse() {
    await page.locator('[data-act="course"]').click()
    await page.locator('#guide-next').waitFor()
  }
  const card = page.locator('section[aria-labelledby="guide-next"]')
  const dialog = page.locator('dialog.guidance[open]')
  const change = async () => {
    await card.locator('[data-path="guidance"]').click()
    await dialog.locator('summary').click()
  }
  const order = n => dialog.locator('[name="prep-'+n+'"]')
  const savePath = async () => {
    await dialog.locator('button[type=submit]').click()
    await dialog.waitFor({state:'detached'})
  }
  await page.goto(origin)
  await openCourse()
  const target = await page.evaluate(async () => {
    const packs = [...Kana.charts,...Course,...(window.FieldTasks || [])]
    const i = packs.findIndex(p => p.id === 'lesson-1')
    const n = 1
    const section = packs[i].units[n]
    const index = section.questions.findIndex(q => q.skill === 'grammar' && q.choices)
    const prompt = section.questions[index]
    const unit = packs[i].id+'/'+n
    const key = unit+'/'+index
    data.course.start = unit
    data.course.completed = ['greetings/0']
    data.course.overrides = ['lesson-1/3']
    data.course.events = [
      {key:'lesson-2/0/0',unit:'lesson-2/0',skill:'reading',at:1,verified:true,verdict:'correct'},
      {key,unit,skill:prompt.skill,at:2,verified:true,verdict:'incorrect',choice:true},
      {key,unit,skill:prompt.skill,at:3,verified:true,verdict:'correct',assisted:true,choice:true}
    ]
    await save()
    return {i,n,index,unit,key,title:section.title,prompt:prompt.prompt,answer:prompt.answers[0]}
  })
  const {i,n,index} = target
  assert(i >= 0 && n > 0 && index > 0)
  const retry = 'reviewPrompt/'+i+'/'+n+'/'+index
  await go('path')
  assert((await card.locator('h2').innerText()).includes(target.title))
  assert.equal(await card.locator('[data-path^="reviewPrompt/"]').count(),1)
  assert.match(await card.locator('[data-path="'+retry+'"]').innerText(),/Retry Grammar/)
  await change()
  await order(1).selectOption('first')
  await order(2).selectOption('section')
  await dialog.locator('[name="prep"]').uncheck()
  await dialog.locator('[name="grammar"]').selectOption('full')
  await savePath()
  const wordPrep = card.locator('button.primary[data-path^="words/"]')
  await wordPrep.waitFor()
  const wordRoute = await wordPrep.getAttribute('data-path')
  const preview = await card.locator('[lang="ja"]').innerText()
  assert(preview.trim())
  assert.equal(await card.locator('[data-path="unit/'+i+'/'+n+'"]').count(),1)
  await page.reload()
  await openCourse()
  assert.equal(await wordPrep.getAttribute('data-path'),wordRoute)
  assert.equal(await card.locator('[lang="ja"]').innerText(),preview)
  await change()
  assert.equal(await order(1).inputValue(),'first')
  assert.equal(await order(2).inputValue(),'section')
  assert.equal(await dialog.locator('[name="prep"]').isChecked(),false)
  assert.equal(await dialog.locator('[name="grammar"]').inputValue(),'full')
  await order(1).selectOption('section')
  await savePath()
  assert.equal(await card.locator('[data-path^="words/"]').count(),0)
  const progress = () => page.evaluate(() => {
    const {events,completed,overrides,start,settings,guidance} = data.course
    return {events,completed,overrides,start,settings,guidance}
  })
  const before = await progress()
  await go(retry)
  const session = await page.evaluate(() => data.course.session)
  assert.equal(session.kind,'Focused review')
  assert.equal(session.queue.length,1)
  const [question] = session.queue
  assert.equal(question.key,target.key)
  assert.equal(question.unit,target.unit)
  assert.equal(question.prompt,target.prompt)
  assert.equal(await page.locator('.task').innerText(),target.prompt)
  assert.deepEqual(await progress(),before)
  const correct = question.choices.indexOf(target.answer)
  assert(correct >= 0)
  await go('answer/'+correct)
  await go('next')
  const after = await progress()
  const result = after.events.pop()
  assert.deepEqual(after,before)
  assert.equal(result.key,target.key)
  assert.equal(result.kind,'Focused review')
  assert.equal(result.verdict,'correct')
  assert.equal(result.assisted,false)
  assert.equal(await page.evaluate(() => data.course.session),null)
  await go('path')
  assert.equal(await card.locator('[data-path="'+retry+'"]').count(),0)
  assert.deepEqual(errors,[])
}

async function main() {
  const browser = await chromium.launch({headless:true,executablePath:process.env.CHROME})
  try {
    const page = await browser.newPage({viewport:{width:360,height:780},serviceWorkers:'block'})
    await run(page)
    console.log('Guidance passed: lesson-specific vocabulary settings, persistent preview and single-prompt review.')
  } finally {
    await browser.close()
  }
}
main().catch(error => {console.error(error); process.exitCode = 1})
