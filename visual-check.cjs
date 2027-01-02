// Isolated Chromium, real markup. Use CHROME and PLAYWRIGHT_CORE as in integrated-check.cjs.
const assert = require('node:assert/strict')
const path = require('node:path')
const {chromium} = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')
const origin = 'https://layout.invalid'

// Enlarge the computed type, including pixel and clamp sizes, without scaling the viewport.
// This is a text stress test, not an emulation of a particular platform font setting.
function inspect(scale) {
  const modal = document.querySelector('dialog:modal')
  const root = modal || document.querySelector('#app')
  // #app persists across routes. Only scale the newly rendered descendants once.
  const all = [...root.querySelectorAll('*')].filter(el => el.getClientRects().length)
  if (scale !== 1) {
    const sizes = all.map(el => parseFloat(getComputedStyle(el).fontSize))
    all.forEach((el,i) => { el.style.fontSize = sizes[i]*scale+'px' })
  }
  const issues = []
  if (!modal && document.documentElement.scrollWidth > innerWidth+1)
    issues.push('page width '+document.documentElement.scrollWidth)
  if (modal && modal.scrollWidth > modal.clientWidth+1) issues.push('horizontal dialog scroll')
  for (const el of all) {
    if (!el.matches('button, h1, h2, .task, summary, input, select[data-config], .chart, .tabs, .actions, nav')) continue
    const box = el.getBoundingClientRect()
    const name = el.dataset.path || el.id || el.innerText?.slice(0,30) || el.tagName
    if (box.left < -1 || box.right > innerWidth+1) issues.push(name+' outside viewport')
    if (!el.matches('input') && el.scrollWidth > el.clientWidth+2)
      issues.push(name+' text overflow '+el.scrollWidth+'/'+el.clientWidth+' at '+getComputedStyle(el).fontSize)
    if (el.matches('button') && el.scrollHeight > el.clientHeight+2) issues.push(name+' clipped vertically')
    if (el.matches('.tabs button') && (box.width < 44 || box.height < 44)) issues.push(name+' small tab')
  }
  return issues
}

// Native selects can crop the selected caption while reporting no overflow.
// A single-option copy measures the active text, padding and browser arrow
// using the same font and styling as the control on the page.
function clippedSelections(controls) {
  const issues = []
  for (const el of controls) {
    const option = el.selectedOptions[0]
    const probe = el.cloneNode(false)
    probe.append(option.cloneNode(true))
    Object.assign(probe.style, {position:'fixed',visibility:'hidden',width:'max-content',maxWidth:'none'})
    el.after(probe)
    const needed = Math.ceil(probe.getBoundingClientRect().width)
    probe.remove()
    const available = Math.ceil(el.getBoundingClientRect().width)
    if (needed > available+1)
      issues.push(el.dataset.config+' clips “'+option.text+'” ('+needed+'px needed, '+available+'px available)')
  }
  return issues
}

async function check(browser, width, scale, problems) {
  const page = await browser.newPage({viewport:{width,height:690},isMobile:true,hasTouch:true,serviceWorkers:'block'})
  page.setDefaultTimeout(8000)
  const label = width+'px / '+Math.round(scale*100)+'%'
  page.on('pageerror', error => problems.push(label+' '+error.message))
  await page.route('**/*', route => {
    const url = new URL(route.request().url())
    const file = url.pathname==='/' ? 'index.html' : url.pathname.slice(1)
    if (url.origin!==origin || !/^(index\.html|[\w-]+\.(js|css|webmanifest)|icons\/[\w-]+\.(svg|png))$/.test(file))
      return route.abort()
    return route.fulfill({path:path.join(__dirname,file)})
  })
  async function fit(screen) {
    const issues = await page.evaluate(inspect,scale)
    if (issues.length) problems.push(label+' '+screen+' '+issues.join(', '))
  }
  const action = key => page.locator('[data-path="'+key+'"]')
  async function activate(control) {
    const old = await page.locator('main').elementHandle()
    await control.press('Enter')
    await page.waitForFunction(el=>!el.isConnected,old)
  }
  await page.goto(origin)
  const entry = page.locator('[data-act="course"]')
  await entry.waitFor()
  await fit('Today')
  await activate(entry)
  await fit('Course')
  const tabs = page.locator('.tabs button')
  assert.equal(await tabs.count(),6)
  const wraps = await tabs.evaluateAll(buttons=>buttons.filter(el=>{
    const r=document.createRange()
    r.selectNodeContents(el)
    return r.getClientRects().length>1
  }).map(el=>el.innerText))
  if (wraps.length) problems.push(label+' split tab labels: '+wraps.join(', '))
  await tabs.first().focus()
  for (let i=1;i<6;i++) {
    await page.keyboard.press('Tab')
    assert(await tabs.nth(i).evaluate(el=>el.matches(':focus-visible') &&
      getComputedStyle(el).outlineStyle!=='none' && parseFloat(getComputedStyle(el).outlineWidth)>=2), 'tab focus '+i)
  }
  await activate(page.locator('.tabs [data-path="options"]'))
  await fit('Preferences')
  const preferences = page.locator('select[data-config]')
  async function checkSelection(state) {
    const issues = await preferences.evaluateAll(clippedSelections)
    if (issues.length) problems.push(label+' '+state+' '+issues.join(', '))
  }
  await checkSelection('Default preferences')
  async function setPreference(key,value) {
    const control = page.locator('select[data-config="'+key+'"]')
    await control.selectOption(value)
    assert.equal(await control.inputValue(),value)
  }
  await setPreference('script','avoid')
  await setPreference('source','clips')
  await setPreference('listen','recorded')
  await setPreference('policy','manual')
  await checkSelection('Recognition and recorded audio')
  await setPreference('policy','uniform')
  await checkSelection('Uniform correction interval')
  await activate(page.locator('.tabs [data-path="tools"]'))
  await fit('Tools')
  for (const name of ['import','recovery','voice']) {
    const trigger = action(name)
    await trigger.press('Enter')
    const modal = page.locator('dialog:modal')
    await modal.waitFor()
    assert(await modal.evaluate(el=>document.getElementById(el.getAttribute('aria-labelledby'))?.textContent.trim()))
    if (name==='recovery') await modal.getByRole('heading',{name:'Back up this profile'}).waitFor()
    if (name==='voice') {
      await modal.getByText('Automatic milestone choices',{exact:true}).click()
      await modal.getByText('Personal recording archive',{exact:true}).click()
    }
    const close=modal.getByRole('button',{name:'Close',exact:true}).first()
    await close.waitFor()
    await page.locator('dialog:modal:focus-within').waitFor()
    await fit(name)
    await close.focus()
    await page.keyboard.press('Tab')
    assert(await modal.evaluate(el=>el.contains(document.activeElement)),name+' tab escaped modal')
    await page.keyboard.press('Escape')
    await modal.waitFor({state:'hidden'})
    if (!await trigger.evaluate(el=>el===document.activeElement)) problems.push(label+' '+name+' lost focus on close')
  }
  // A disposable personal list exposes the actual MP3 picker and consent controls.
  await page.evaluate(() => data.lists.push({name:'Synthetic list',words:[['てすと','synthetic']]}))
  const listening=action('listening')
  await listening.press('Enter')
  const lab=page.locator('dialog:modal')
  await lab.waitFor()
  await lab.getByRole('button',{name:'Personal audio practice'}).click()
  await lab.getByText('Saved personal clips',{exact:true}).click()
  await fit('Personal audio practice')
  await lab.getByRole('button',{name:'Close',exact:true}).click()
  await lab.waitFor({state:'hidden'})
  await activate(page.locator('.tabs [data-path="path"]'))
  const lesson=page.locator('.course-menu button').filter({hasText:'GENKI I 3e · Lesson 1 ·'})
  await activate(lesson)
  await fit('Lesson 1')
  await activate(page.locator('.unit').first())
  await fit('Overview')
  await activate(action('start'))
  await fit('Question')
  const answer = page.locator('#courseAnswer')
  await answer.fill('teacher')
  await activate(answer)
  await page.getByRole('heading',{name:'Correct',exact:true}).waitFor()
  await fit('Feedback')
  await activate(action('next'))
  await activate(page.locator('.tabs [data-path="timetable"]'))
  await fit('Session plan during activity')
  await activate(action('resume'))
  assert(await page.locator('#courseAnswer').isVisible(), 'resume active question')
  await page.setViewportSize({width,height:370})
  await fit('Short viewport')
  await answer.focus()
  await answer.scrollIntoViewIfNeeded()
  assert(await answer.evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight+1))
  await page.close()
  console.log('Checked',label)
}
async function main() {
  const browser = await chromium.launch({executablePath:process.env.CHROME})
  const problems = []
  try {
    for (const [width,scale] of [[320,1],[320,1.5],[390,1.5]]) await check(browser,width,scale,problems)
    assert.deepEqual(problems,[])
    console.log('PASS phone layout, keyboard journey and dialog focus')
  } finally { await browser.close() }
}
main().catch(error=>{console.error(error);process.exitCode=1})
