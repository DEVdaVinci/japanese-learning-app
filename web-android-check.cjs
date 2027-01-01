// Synthetic Chromium test for a trusted candidate. No installation or device access.
// Set CHROME and PLAYWRIGHT_CORE, then run node web-android-check.cjs --apk PATH
const assert = require('node:assert/strict')
const {spawnSync} = require('node:child_process')
const {randomUUID} = require('node:crypto')
const {resolve} = require('node:path')
const {parseArgs} = require('node:util')
const origin = 'https://kotoba.invalid'

function readAssets(apk) {
  // Keep the APK read-only. No ZIP entries are extracted to disk.
  const script = String.raw`
import base64, json, re, sys, zipfile
with zipfile.ZipFile(sys.argv[1]) as package:
    assets = {}
    for item in package.infolist():
        if not re.fullmatch(r"assets/(index\.html|[\w.-]+\.(js|css|webmanifest)|icons/[\w.-]+\.png|audio/(lesson/)?[\w.-]+\.mp3)",item.filename):
            continue
        key = item.filename[7:]
        if key in assets or not item.file_size:
            sys.exit("Duplicate or empty asset: " + key)
        assets[key] = base64.b64encode(package.read(item)).decode("ascii")
    print(json.dumps(assets))
`
  const proc = spawnSync(process.platform === 'win32' ? 'python' : 'python3',
    ['-I', '-B', '-c', script, resolve(apk)], {encoding:'utf8', maxBuffer:96*1024*1024})
  if (proc.error) throw proc.error
  assert.equal(proc.status, 0, proc.stderr)
  return JSON.parse(proc.stdout)
}

function androidPage(html) {
  // Mirror MainActivity.offlinePage's inline script and media restrictions.
  const nonce = randomUUID()
  const policy = "default-src 'none'; script-src 'self' 'nonce-" + nonce +
    "'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' data: blob:; " +
    "manifest-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-src 'none'"
  return html.replace('<meta', '<meta http-equiv="Content-Security-Policy" content="'+policy+'"><meta')
    .replaceAll('<script>', '<script nonce="'+nonce+'">')
}

async function main() {
  const {values:{apk}} = parseArgs({options:{apk:{type:'string'}}})
  assert(apk && process.env.CHROME, 'Set CHROME and supply --apk PATH')
  const {chromium} = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')
  const assets = readAssets(apk)
  const text = key => Buffer.from(assets[key], 'base64').toString('utf8')
  const html = text('index.html')
  const version = html.match(/Japanese Learning App\s*·\s*([\d.]+)/)?.[1]
  assert(version, 'Missing packaged app version')
  const manifest = JSON.parse(text('app.webmanifest'))
  for (const icon of manifest.icons) assert(assets[icon.src], 'Missing icon '+icon.src)
  const clips = Object.fromEntries(Object.entries(assets).filter(([k]) => k.endsWith('.mp3')))
  const types = {js:'application/javascript',css:'text/css',webmanifest:'application/manifest+json',png:'image/png'}
  const browser = await chromium.launch({executablePath:process.env.CHROME})
  try {
    const context = await browser.newContext({serviceWorkers:'block',offline:true,viewport:{width:390,height:844}})
    const errors = []
    const requested = new Set()
    await context.route('**/*', route => {
      const url = new URL(route.request().url())
      const key = url.pathname.slice(1)
      if (url.origin === origin && key === '') {
        return route.fulfill({contentType:'text/html; charset=utf-8',body:androidPage(html)})
      }
      const type = types[key.split('.').at(-1)]
      if (url.origin !== origin || !type || !Object.hasOwn(assets,key)) {
        errors.push('Unexpected asset request: '+url.href)
        return route.abort()
      }
      requested.add(key)
      return route.fulfill({contentType:type,body:Buffer.from(assets[key],'base64')})
    })
    const page = await context.newPage()
    page.setDefaultTimeout(15000)
    page.on('pageerror',error=>errors.push(error.message))
    await page.addInitScript(files => {
      const state = window.fixture = {started:[],missing:[]}
      addEventListener('securitypolicyviolation', e=>state.missing.push('CSP '+e.violatedDirective))
      window.LessonSpeech = {
        clip(key) {
          const name = /^ja\d{3}$/.test(key) ? 'audio/'+key+'.mp3' : key
          if (!/^audio\/(?:lesson\/[a-z0-9-]+|ja\d{3})\.mp3$/.test(name) || !files[name]) {
            state.missing.push(key)
            return ''
          }
          state.lastClip = name
          return 'data:audio/mpeg;base64,'+files[name]
        },
        stop(){}, cancel(){},
        say(){throw Error('Unexpected device voice fallback')},
        listen(){throw Error('Unexpected microphone request')}
      }
      const play = HTMLMediaElement.prototype.play
      HTMLMediaElement.prototype.play = async function(...args) {
        const clip = state.lastClip
        this.muted = true
        await play.apply(this,args)
        if (!clip || this.currentSrc !== 'data:audio/mpeg;base64,'+files[clip]) throw Error('Wrong audio source')
        state.started.push(clip)
      }
    },clips)
    const button = action=>page.locator('[data-path="'+action+'"]').first()
    async function go(action) {
      const main = await page.locator('main').elementHandle()
      await button(action).click()
      // Playback updates its own note. Grading and navigation redraw only
      // after the transaction completes, so wait for the previous task to retire.
      if (!['audio','playExample'].includes(action)) {
        await page.waitForFunction(node=>!node.isConnected,main)
      }
      await main.dispose()
    }
    const openCourse = async () => {
      await page.goto(origin)
      await page.waitForFunction(()=>ready)
      await page.locator('[data-act="course"]').click()
      await button('tools').waitFor()
    }
    const clean = async () => {
      assert.deepEqual(errors,[])
      assert.deepEqual(await page.evaluate(()=>fixture.missing),[])
    }
    await openCourse()
    const {paths,idx,unit} = await page.evaluate(()=>{
      const packs = [...Kana.charts,...Course]
      const idx = packs.findIndex(p=>p.id==='lesson-1')
      return {paths:[...new Set([...nativeReadings.values()].map(id=>'audio/'+id+'.mp3')
        .concat(Object.values(CourseAudio)))],idx,unit:packs[idx].units[0]}
    })
    assert.deepEqual(paths.sort(),Object.keys(clips).sort(),'Missing or unmapped APK recording')
    for (const [,key] of html.matchAll(/(?:src|href)="([\w.-]+\.(?:js|css))"/g)) {
      assert(requested.has(key),'Packaged page did not load '+key)
    }
    await go('pack/'+idx)
    await go('unit/'+idx+'/0')
    await go('playExample')
    await page.waitForFunction(()=>fixture.started.length===1)
    const firstClip = await page.evaluate(()=>fixture.started[0])
    assert.match(firstClip,/^audio\/lesson\//)
    await go('start')
    const questions = unit.questions.filter(q=>!/^Delayed\b/i.test(q.prompt))
    assert(questions.length>1 && questions.some(q=>q.skill==='listening'))
    for (const [i,q] of questions.entries()) {
      await page.locator('.task').waitFor()
      assert.equal((await page.locator('.task').innerText()).trim(),q.prompt.trim())
      if (q.skill==='listening') {
        await go('audio')
        await page.locator('#soundNote').filter({hasText:/Downloaded synthetic example|Course recording/}).waitFor()
      }
      if (q.skill==='speaking') await go('model')
      else if (q.choices) {
        const answers = await page.locator('.choices button').allInnerTexts()
        const index = answers.findIndex(a=>q.answers.includes(a))
        assert(index>=0,'Missing answer for '+q.prompt)
        await go('answer/'+index)
      } else {
        await page.locator('#courseAnswer').fill(q.answers[0])
        await go('check')
      }
      await page.locator('.chart[role=status] h2').filter({hasText:/^(Correct|Compare your response)$/}).waitFor()
      await go('next')
      if (i===0) {
        await go('pauseCourse')
        await page.locator('[data-act="course"]').waitFor()
        await page.evaluate(()=>nextWrite)
        await clean()
        await openCourse()
        if (await button('resume').isVisible()) await go('resume')
        assert.equal(await page.evaluate(()=>data.course.events.length),1)
      }
    }
    await page.getByRole('heading',{name:'Section completed',exact:true}).waitFor()
    await page.evaluate(()=>nextWrite)
    await clean()
    await openCourse()
    const saved = await page.evaluate(()=>({
      keys:data.course.events.map(e=>e.key),complete:data.course.completed.includes('lesson-1/0'),
      paused:!!data.course.session,listened:data.course.events.some(e=>e.plays>0)
    }))
    assert.deepEqual(saved,{keys:questions.map((_,i)=>'lesson-1/0/'+i),complete:true,paused:false,listened:true})
    await clean()
    console.log('PASS synthetic APK '+version+': '+requested.size+' web dependencies, '+paths.length+
      ' mapped recordings, muted bridge playback, pause/resume, '+saved.keys.length+' persisted tasks.')
    console.log('Chromium fixture only. Native Android callbacks, microphone, OCR, upgrades and signing remain untested.')
  } finally {await browser.close()}
}
main().catch(error=>{console.error(error);process.exitCode=1})
