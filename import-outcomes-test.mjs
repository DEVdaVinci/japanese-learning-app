// node import-outcomes-test.mjs. Set CHROME and PLAYWRIGHT_CORE for the mobile flow.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
import {createRequire} from 'node:module'

const read = file => readFileSync(new URL(file, import.meta.url), 'utf8')
const source = read('./import-outcomes.js')
const sandbox = {window:{}}
vm.runInNewContext(source.replace('{open, add, enabled}', '{open, add, enabled, history, totals, compare}'), sandbox)
const {add, history, totals, compare} = sandbox.window.ImportOutcomes
const data = {}
const sample = {method:'photo', outcome:'completed', seconds:12, correctionSeconds:3, count:4}
for (const invalid of [{method:'private'}, {outcome:'private'}, {count:1}, {count:Infinity},
  {seconds:NaN}, {seconds:-1}, {correctionSeconds:13}, {correctionSeconds:-1}]) {
  assert.equal(add(data, {...sample, ...invalid}), false)
}
assert.deepEqual(data, {})
assert.ok(add(data, {...sample, text:'private', context:'private', image:'private', name:'private'}))
assert.deepEqual(JSON.parse(JSON.stringify(data.importOutcomes.observations)), [{...sample, context:'Unspecified'}])
for (const flag of [false, 'false', 'true', 1, null, []]) {
  data.importOutcomes.enabled = flag
  assert.equal(add(data, sample), false)
  assert.equal(data.importOutcomes.observations.length, 1)
}
data.importOutcomes.enabled = true
for (let i = 0; i < 51; i++) {
  assert.ok(add(data, {...sample, outcome:'abandoned', count:0, seconds:i+3}))
}
assert.equal(data.importOutcomes.observations.length, 50)
assert.equal(data.importOutcomes.observations[0].seconds, 4)
console.log('Import timing validation, retention, privacy and opt-out passed.')

const attempts = history({importOutcomes:{observations:[
  {...sample, method:'manual', seconds:24, correctionSeconds:0},
  sample,
  {...sample, outcome:'abandoned', count:40, seconds:20, correctionSeconds:10},
  {...sample, outcome:'unknown', seconds:600},
  {...sample, method:'mixed', outcome:'abandoned', seconds:600}
]}})
const manual = totals(attempts, 'manual')
const photo = totals(attempts, 'photo')
assert.equal(photo.words, 4)
assert.equal(photo.correction, 0.75)
assert.equal(photo.unsavedSeconds, 20)
assert.equal(photo.allPerWord, 8)
assert.match(compare(manual, photo), /3\.0 s less.*Including unsaved attempts.*2\.0 s more/)
const unsaved = totals(attempts.filter(row => row.outcome === 'abandoned'), 'photo')
assert.equal(unsaved.allPerWord, null)
assert.match(compare(manual, unsaved), /Save a photo list/)
console.log('Saved-list timing and total time including unsaved attempts passed.')

async function mobile() {
  const {chromium} = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core')
  const browser = await chromium.launch({executablePath:process.env.CHROME, headless:true})
  try {
    const page = await browser.newPage({viewport:{width:320, height:640}})
    const styles = read('./index.html').split('<style>')[1].split('</style>')[0]
    await page.route('**/*', route => route.request().url() === 'https://study.invalid/'
      ? route.fulfill({contentType:'text/html', body:'<style>' + styles + '</style><button>History</button>'})
      : route.abort())
    await page.goto('https://study.invalid/')
    await page.addScriptTag({content:source})
    await page.addScriptTag({content:read('./imports.js')})
    await page.evaluate(async () => {
      function check(condition, message) {
        if (!condition) throw Error(message)
      }
      const data = {research:{enabled:true, context:'Quiet'}}
      const rows = () => data.importOutcomes?.observations || []
      let saves = 0, fail = true, time = 0, hidden = false
      const save = async () => { saves++ }
      const options = {data, save, lists:[], async onSave() { if (fail) throw Error('Storage failed') }}
      const get = id => document.getElementById('import-' + id)
      const method = name => document.querySelector('[data-method=' + name + ']').click()
      const edit = (input, value) => {
        input.focus()
        input.value = value
        input.dispatchEvent(new Event('input', {bubbles:true}))
      }
      const hide = value => {
        hidden = value
        document.dispatchEvent(new Event('visibilitychange'))
      }
      Object.defineProperty(document, 'hidden', {get:() => hidden})
      performance.now = () => time
      window.StudyPhoto = {pick() { window.photoResult('猫,cat\n犬,dog','') }}
      Imports.open(options)
      get('close').click()
      check(!rows().length, 'Opening alone counted')
      Imports.open(options)
      check(get('record').getClientRects().length > 0, 'Timing opt-out hidden')
      check(get('context').value === 'Unspecified', 'Research setting carried over without consent')
      get('copy-context').click()
      check(get('context').value === 'Quiet', 'Explicit research setting missing')
      method('photo')
      time += 1000
      hide(true)
      time += 10000
      hide(false)
      get('pick').click()
      time += 2000
      get('preview').click()
      edit(get('name'), 'Practice')
      const field = get('rows').querySelectorAll('input[type=text]')[1]
      edit(field, 'kitten')
      time += 3000
      field.blur()
      await get('save').onclick()
      check(!rows().length && !saves, 'Failed save counted')
      fail = false
      time += 2000
      await get('save').onclick()
      const first = rows()[0]
      check(first.method === 'photo' && first.outcome === 'completed' && first.count === 2, 'Photo missing')
      check(first.seconds === 8 && first.correctionSeconds === 3, 'Visibility or editing clock')
      check(first.context === 'Quiet' && !localStorage.length && saves === 1, 'Context or duplicate writes')
      check(!/Practice|kitten|猫|cat/.test(JSON.stringify(data.importOutcomes)), 'Content retained')
      Imports.open(options)
      check(get('context').value === 'Unspecified', 'Consent persisted across imports')
      method('photo')
      edit(get('text'), '猫,cat\n犬,dog')
      get('preview').click()
      edit(get('name'), 'Typed')
      await get('save').onclick()
      check(rows()[1].method === 'paste' && rows()[1].context === 'Unspecified', 'Typed source or setting')
      Imports.open(options)
      method('photo')
      get('pick').click()
      get('preview').click()
      get('add').click()
      get('close').click()
      check(rows()[2].method === 'mixed' && rows()[2].outcome === 'abandoned', 'Mixed attempt')
      Imports.open(options)
      method('photo')
      time += 50000
      get('close').click()
      check(rows()[3].method === 'photo' && rows()[3].outcome === 'abandoned', 'Closed photo')
      check(rows()[3].seconds === 50 && rows()[3].count === 0, 'Time lost on close before preview')
      Imports.open(options)
      method('manual')
      get('copy-context').click()
      get('record').click()
      check(get('context').value === 'Unspecified' && get('copy-context').hidden, 'Context retained after opt-out')
      get('close').click()
      check(rows().length === 4, 'Attempt opt-out')
      const dialog = ImportOutcomes.open({data,save})
      const summary = () => dialog.querySelector('[role=status]').textContent
      check(dialog.scrollWidth <= dialog.clientWidth && dialog.contains(document.activeElement), 'Mobile layout or focus')
      check(summary().includes('manual list'), 'Missing baseline')
      dialog.querySelector('button').click()
      Imports.open(options)
      method('manual')
      get('copy-context').click()
      get('add').click()
      edit(get('name'), 'Manual')
      const inputs = get('rows').querySelectorAll('input[type=text]')
      ;['水','water','木','tree'].forEach((v,i) => edit(inputs[i],v))
      time += 16000
      await get('save').onclick()
      check(rows()[4].method === 'manual' && rows()[4].correctionSeconds === 0, 'Manual entry')
      ImportOutcomes.add(data, {method:'manual', count:4, seconds:20, correctionSeconds:0, outcome:'completed'})
      document.querySelector('body > button').focus()
      const report = ImportOutcomes.open({data,save})
      const status = () => report.querySelector('[role=status]').textContent
      check(status().includes('2.0 s less') && status().includes('23.0 s more'), 'Unsaved effort missing')
      const values = () => [...report.querySelectorAll('tbody tr')].map(row => [...row.cells].slice(1).map(c => c.textContent).join('/'))
      check(values().join() === '2/1,0/1,6/2,6.0/4.0,0.0/1.5,—/50.0,6.0/29.0', 'Totals: ' + values())
      check(report.scrollWidth <= report.clientWidth, 'Comparison overflow')
      const setting = report.querySelector('select')
      setting.value = 'Quiet'
      setting.onchange()
      check(status().includes('4.0 s less') && !status().includes('Including unsaved'), 'Setting comparison')
      check(values().at(-1) === '8.0/4.0', 'Unsaved time crossed settings')
      setting.value = 'Unspecified'
      setting.onchange()
      check(status().includes('Save a photo list') && values().at(-1) === '5.0/—', 'Compared without saved words')
      const toggle = report.querySelector('input')
      toggle.checked = false
      await toggle.onchange()
      report.querySelector('button').click()
      Imports.open(options)
      check(!get('record').checked, 'Global opt-out')
      method('manual')
      get('close').click()
      check(rows().length === 6 && !localStorage.length, 'Opt-out leaked times')
      data.research.enabled = 'false'
      data.importOutcomes.enabled = true
      Imports.open(options)
      check(get('copy-context').hidden, 'Malformed consent allowed copying')
      get('copy-context').click()
      check(get('context').value === 'Unspecified', 'Copied with malformed consent')
      get('close').click()
      // A fallback must keep the learner's draft and avoid inflating the manual baseline.
      window.StudyPhoto = {pick() {}}
      Imports.open(options)
      method('photo')
      get('pick').click()
      time += 14000
      method('manual')
      get('add').click()
      const manual = get('rows').querySelectorAll('input[type=text]')
      ;['猫','cat','犬','dog'].forEach((v,i) => edit(manual[i],v))
      window.photoResult('水,water','')
      check(!get('text').value && get('source').hidden, 'Late photo interrupted manual entry')
      edit(get('name'),'Fallback')
      time += 8000
      await get('save').onclick()
      check(rows().at(-1).method === 'mixed' && rows().at(-1).seconds === 22, 'Photo time counted as manual')
      Imports.open(options)
      method('photo')
      get('pick').click()
      edit(get('text'),'猫,cat\n犬,dog')
      window.photoResult('水,water','')
      check(get('text').value === '猫,cat\n犬,dog', 'Late photo appended to replacement text')
      get('preview').click()
      get('close').click()
      check(rows().at(-1).method === 'mixed', 'Interrupted recognition counted as a single method')
      data.importOutcomes.enabled = false
      window.confirm = () => true
      const last = ImportOutcomes.open({data,save})
      last.querySelector('[data-clear]').click()
      check(!rows().length && !data.importOutcomes.enabled, 'Clear history')
    })
    await page.keyboard.press('Escape')
    await page.waitForSelector('dialog', {state:'detached'})
    assert.equal(await page.evaluate(() => document.activeElement.textContent), 'History')
    console.log('Mobile comparison, timing, provenance, keyboard dismissal and settings passed.')
  } finally { await browser.close() }
}

if (process.env.CHROME) await mobile()
