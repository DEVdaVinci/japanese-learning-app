// node budget-test.mjs
// Set CHROME and PLAYWRIGHT_CORE to run the isolated browser test.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
import {createRequire} from 'node:module'

const source = readFileSync(new URL('./budget.js', import.meta.url), 'utf8')
const window = {}
vm.runInNewContext(source.replace('Object.freeze({view, bind})',
  'Object.freeze({view, bind, readPlan, allocate, persist, today})'), {window})
const {view, readPlan, allocate, persist, today} = window.Budget
const activities = [
  {id:'r', title:'Review', category:'review', minutes:20, reason:'Due now'},
  {id:'l', title:'Lesson', category:'lesson', minutes:16, reason:'Next chapter'},
  {id:'v', title:'Words', category:'vocab', minutes:10, reason:'New words'},
  {id:'a', title:'Audio', category:'listening', minutes:6, reason:'Practice listening'}
]
function calculate(settings, list = activities) {
  const plan = readPlan({budgetPlan:{day:today(), ...settings}}, list)
  const totals = allocate(plan)
  return {plan, totals, amounts:Array.from(plan.rows, row => row.amount)}
}

test('guided mode uses the learner budget and adapts to current workload', () => {
  const data = {prefs:{budget:15}}
  const plan = readPlan(data, activities)
  assert.equal(allocate(plan).remaining, 15)
  assert.equal(plan.rows[0].amount, 15)
  assert.deepEqual(calculate({target:29}).amounts, [20,3,3,3])
  assert.deepEqual(calculate({target:29}, activities.slice(1)).amounts, [13,10,6])
  assert.equal(calculate({target:70}).totals.available, 18)
  assert.equal(calculate({target:0}).totals.planned, 0)
  assert.deepEqual(calculate({target:10, rules:[{id:'r', priority:'Low'}]}).amounts, [0,4,3,3])
})

test('firm floors survive overload and flexible floors share scarce time', () => {
  const rules = [{id:'v', min:7, firmMin:true}, {id:'a', min:5}]
  assert.deepEqual(calculate({target:9, rules}).amounts, [0,0,7,2])
  const {totals, amounts} = calculate({target:3, rules})
  assert.deepEqual(amounts, [0,0,7,0])
  assert.equal(totals.available, -4)
  assert.match(view({budgetPlan:{target:3, rules}}, activities), /4 min over budget/)
})

test('flexible caps stretch only after other work and firm caps always hold', () => {
  const rules = [{id:'r', max:4, firmMax:false}, {id:'l', max:8, firmMax:true}]
  const pair = activities.slice(0,2)
  assert.deepEqual(calculate({target:12, rules}, pair).amounts, [4,8])
  assert.deepEqual(calculate({target:24, rules}, pair).amounts, [16,8])
  assert.deepEqual(calculate({target:24, rules, daily:[{id:'l', override:19}]}, pair).amounts, [16,8])
})

test('pins and settings persist across dates, daily edits and reservations expire', () => {
  const data = {}
  const {plan, amounts} = calculate({target:20, rules:[{id:'v', pinned:true, amount:4}],
    daily:[{id:'l', override:7, booked:2}]})
  assert.deepEqual(amounts, [9,7,4,0])
  let writes = 0
  persist(data, plan, () => writes++)
  assert.equal(writes, 1)
  const saved = JSON.parse(JSON.stringify(data.budgetPlan))
  assert.equal(calculate(saved).totals.remaining, 18)
  assert.deepEqual(calculate({...saved, day:'yesterday'}).amounts, [16,0,4,0])
  assert.deepEqual(calculate({...saved, mode:'Manual', target:5}).amounts, [20,7,4,6])
})

test('earlier sessions consume time even if unavailable or above a revised cap', () => {
  const {totals, amounts} = calculate({target:15, daily:[{id:'old', booked:4}, {id:'r', booked:8}],
    rules:[{id:'r', max:3}]})
  assert.deepEqual(amounts, [8,1,1,1])
  assert.equal(totals.remaining, 3)
  assert.equal(totals.planned, 3)
  assert.equal(totals.previous, 4)
})

test('view is read-only, handles empty days, escapes text and guards stale settings', () => {
  const unsafe = '<img src=x onerror="alert(1)">&\''
  const data = {budgetPlan:{target:'bad', daily:{}, rules:[null, {id:unsafe, priority:unsafe}]}}
  const markup = view(data, [{id:unsafe, title:unsafe, reason:unsafe, category:unsafe, minutes:NaN}])
  assert.doesNotMatch(markup, /<img|data-act|NaN|undefined/)
  assert.match(markup, /&lt;img src=x onerror=&quot;alert\(1\)&quot;&gt;&amp;&#39;/)
  assert.match(view({}, []), /No activities/)
  assert.equal(data.budgetPlan.target, 'bad')
})

test('browser edits, reload, validation, suggestions, override and launch', {skip:!process.env.CHROME}, async () => {
  const html = `<!doctype html><meta charset="utf-8"><main class="path"></main>
    <script>${source}</script>
    <script>
    const activities = ${JSON.stringify(activities)}
    let data = {}, saves = 0, calls = []
    const main = document.querySelector('main')
    function render() {
      main.innerHTML = Budget.view(data, activities)
      Budget.bind(data, activities, () => saves++, (...args) => calls.push(args))
    }
    const field = (name, i=0) => main.querySelectorAll('[name="'+name+'"]')[i]
    function edit(name,value,i=0) {
      const control = field(name,i)
      if (control.type === 'checkbox') control.checked = value
      else control.value = value
      control.dispatchEvent(new Event('change',{bubbles:true}))
    }
    function check(condition, label) {
      if (!condition) throw Error(label)
    }
    try {
      render()
      check(saves === 0, 'no write on render')
      edit('target',10)
      edit('amount',4,1)
      check(field('amount').value === '6', 'override')
      field('auto',1).click()
      check(field('amount').value === '10', 'guided reset')
      edit('budget-mode','Manual')
      edit('target',20)
      check(field('amount').value === '10', 'manual')
      edit('pin',true)
      edit('budget-mode','Guided')
      edit('max',5,1)
      edit('min',8,1)
      check(document.querySelector('#budget-error').textContent, 'validation')
      edit('max',9,1)
      edit('firmMin',true,1)
      edit('target',12)
      data = JSON.parse(JSON.stringify(data))
      render()
      document.querySelector('#budget-fit').click()
      check(data.budgetPlan.target === 18, 'resolve conflict')
      field('start',1).click()
      field('start',1).click()
      check(JSON.stringify(calls) === '[["l",8]]', 'launch once')
      render()
      check(field('booked',1).value === '8' && field('start',1).disabled, 'reserved')
      edit('booked',3,1)
      check(field('start',1).textContent.includes('5 min'), 'correct reservation')
      document.body.textContent = 'PASS'
    } catch (error) { document.body.textContent = error.message }
    </script>`
  const require = createRequire(import.meta.url)
  const {chromium} = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')
  const browser = await chromium.launch({executablePath:process.env.CHROME, headless:true})
  try {
    const context = await browser.newContext({serviceWorkers:'block'})
    try {
      await context.route('**/*', route => route.abort())
      const page = await context.newPage()
      await page.setContent(html)
      assert.equal(await page.locator('body').textContent(), 'PASS')
    } finally { await context.close() }
  } finally { await browser.close() }
})
