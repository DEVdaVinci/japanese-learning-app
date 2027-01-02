// Set CHROME and PLAYWRIGHT_CORE as for browser-check.cjs. PREVIOUS_WEB_ZIP
// points to the 0.5.3 web archive. PREVIOUS_WEB_ZIP_051 and PREVIOUS_WEB_ZIP_052
// add 0.5.1 and 0.5.2 runs. Python reads assets without unpacking to disk.
const assert = require('node:assert/strict')
const {test} = require('node:test')
const {execFileSync} = require('node:child_process')
const path = require('node:path')
const {readFileSync,statSync} = require('node:fs')

const configured = process.env.PREVIOUS_WEB_ZIP
const archives = [
  ['0.5.3', configured || path.resolve(__dirname,'../Japanese-study-0.5.3/Japanese-study-0.5.3-web.zip')],
  ['0.5.1', process.env.PREVIOUS_WEB_ZIP_051],
  ['0.5.2', process.env.PREVIOUS_WEB_ZIP_052]
].filter(([,file])=>file)
if (archives.some(([,file])=>!statSync(file,{throwIfNoEntry:false})?.isFile())) {
  const message = 'prior package required: set PREVIOUS_WEB_ZIP to the 0.5.3 web ZIP'
  if (configured || archives.length>1) { console.error(message); process.exitCode=1 }
  else test.skip(message, () => {})
  return
}
const {chromium} = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')
function loadArchive(archive) { return JSON.parse(execFileSync(process.env.PYTHON || 'python',['-c',`
import json,re,sys,zipfile
with zipfile.ZipFile(sys.argv[1]) as web:
    print(json.dumps({name:web.read(name).decode('utf-8-sig') for name in web.namelist()
                      if re.fullmatch(r'[\\w.-]+\\.(?:html|css|js|webmanifest)',name)}))
`,archive],{encoding:'utf8',maxBuffer:32*1024*1024})) }
const origin = 'https://upgrade.invalid/lesson/'
const types = {html:'text/html',css:'text/css',js:'text/javascript',webmanifest:'application/manifest+json'}

async function snapshot(page) {
  return page.evaluate(async () => {
    await nextWrite
    return new Promise((resolve,reject) => {
      const tx = db.transaction(['state','practice'])
      const profile = tx.objectStore('state').get('local')
      const events = tx.objectStore('practice').getAll()
      tx.oncomplete = () => resolve({profile:profile.result,practice:events.result})
      tx.onabort = () => reject(tx.error)
    })
  })
}

const candidateHTML = readFileSync(path.join(__dirname,'index.html'),'utf8')
const candidateVersion = candidateHTML.match(/<meta name="course-version" content="([\d.]+)">/)?.[1]
assert.equal(candidateVersion,readFileSync(path.join(__dirname,'VERSION'),'utf8').trim())
const moduleFiles = text => [...text.matchAll(/<script src="([^"]+\.js)"/g)].map(match=>match[1]).sort()
for (const [expected, archive] of archives) {
const previous = loadArchive(archive)
const version = previous['index.html']?.match(/Japanese Learning App · (0\.5\.[123])/)?.[1]
assert.equal(version,expected,'Check previous release archive for '+expected)
test(version+' web release to same-origin candidate retains a saved grade, annotations and one copy of every contact',async t => {
  const browser = await chromium.launch({headless:true,executablePath:process.env.CHROME})
  t.after(() => browser.close())
  const context = await browser.newContext({serviceWorkers:'block',viewport:{width:375,height:790}})
  context.setDefaultTimeout(15000)
  const errors = []
  const scripts = [new Set(),new Set()]
  let candidate = false
  context.on('page',page => {
    page.on('pageerror',e=>errors.push(e.message))
    page.on('dialog',d=>d.accept())
  })
  // Serve both app revisions locally on one synthetic origin and block all other requests.
  await context.route('**/*',route=>{
    const req = route.request()
    const url = req.url()
    const name = url.slice(origin.length).split('?')[0] || 'index.html'
    if(!url.startsWith(origin)||!/^[\w-]+\.(html|js|css|webmanifest)$/.test(name))return route.abort()
    const contentType = types[path.extname(name).slice(1)]+'; charset=utf-8'
    if(req.resourceType()==='script') scripts[Number(candidate)].add(name)
    const body = candidate?readFileSync(path.join(__dirname,name)):previous[name]
    assert.ok(body,'Missing fixture asset '+name)
    return route.fulfill({body,contentType})
  })
  const open = async page=>{
    await page.goto(origin)
    await page.locator('[data-act=start]').waitFor()
    assert.deepEqual(errors,[])
  }
  const page = await context.newPage()
  const action = async id => {
    await page.locator('[data-act="'+id+'"]').first().click()
    await page.waitForFunction(()=>!busy)
    await page.evaluate(()=>nextWrite)
  }
  const route = async id => {
    const old = await page.locator('main').elementHandle()
    await page.locator('[data-path="'+id+'"]').first().click()
    await page.waitForFunction(node=>!node.isConnected,old)
    await page.evaluate(()=>nextWrite)
    assert.deepEqual(errors,[],id)
  }
  await open(page)
  await page.getByText('Japanese Learning App · '+version).waitFor()
  await page.evaluate(()=>{Research.open({data,log,save})})
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button',{name:'Open activity & reflections'}).click()
  await dialog.getByRole('checkbox',{name:/Attach context/}).check()
  await dialog.getByRole('button',{name:'Save settings'}).click()
  await dialog.getByRole('button',{name:'Open activity & reflections'}).waitFor()
  await dialog.getByRole('button',{name:'Close',exact:true}).click()
  for(const act of ['start','card','pause','stop','today','course'])await action(act)
  for(const id of ['pack/0','unit/0/0','start'])await route(id)
  const first = await page.evaluate(()=>data.course.session.queue[0])
  assert.equal(first.skill,'kana reading')
  await page.locator('#courseAnswer').fill(first.answers[0])
  await route('check')
  await route('pauseCourse')
  const before = await snapshot(page)
  const grade = before.profile.course.session.grade
  assert.equal(grade.verified,true)
  assert.equal(grade.verdict,'correct')
  assert.equal(before.profile.course.events.length,1)
  assert.equal(before.profile.course.session.active,0)
  assert.equal(before.profile.research.enabled,true)
  assert.equal(before.profile.research.actions.length,2)
  assert.equal(before.practice.length,1)
  assert.equal(before.profile.course.session.courseVersion,version === '0.5.1' ? undefined : version)
  // Keep an old tab alive while the first one receives the new assets.
  const oldTab = await context.newPage()
  await open(oldTab)
  candidate = true
  await page.reload()
  await page.waitForFunction(target=>ready && window.Packs?.version===target,candidateVersion)
  assert.deepEqual([...scripts[0]].sort(),moduleFiles(previous['index.html']))
  assert.deepEqual([...scripts[1]].sort(),moduleFiles(candidateHTML))
  assert.deepEqual(await snapshot(page),before)
  await action('course')
  await page.locator('[data-path=next]').waitFor()
  assert.equal(await page.evaluate(()=>data.course.session.grade===data.course.events[0] &&
    data.course.session.results[0]===data.course.session.grade),true)
  await route('dispute')
  const changed = await snapshot(page)
  assert.equal(changed.profile.revision,before.profile.revision+1)
  assert.equal(changed.profile.course.events.length,1)
  assert.equal(changed.profile.course.events[0].original,grade.verdict)
  assert.equal(changed.profile.course.events[0].verified,false)
  assert.deepEqual(changed.profile.course.events[0],changed.profile.course.session.grade)
  assert.deepEqual(changed.profile.research,before.profile.research)
  assert.deepEqual(changed.practice,before.practice)
  const stale = await oldTab.evaluate(()=>save().then(()=>'',e=>e.message))
  assert.match(stale,/another tab/i)
  assert.deepEqual(await snapshot(page),changed)
  await oldTab.close()
  await route('next')
  const second = await page.evaluate(()=>data.course.session.queue[data.course.session.pos])
  await page.locator('#courseAnswer').fill(second.answers[0])
  await route('check')
  await route('pauseCourse')
  const after = await snapshot(page)
  assert.equal(after.profile.course.events.length,2)
  assert.equal(after.profile.course.events[1].verdict,'correct')
  assert.equal(after.profile.course.events[1].key,second.key)
  assert.equal(after.profile.research.actions.length,3)
  assert.deepEqual(after.profile.research.actions.slice(0,2),before.profile.research.actions)
  assert.equal(after.profile.research.enabled,true)
  assert.deepEqual(after.practice,before.practice)
  await page.reload()
  await page.locator('[data-act=start]').waitFor()
  assert.deepEqual(await snapshot(page),after)
  assert.deepEqual(errors,[])
})
}
