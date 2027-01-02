// Offline synthetic profile. Set PLAYWRIGHT_CORE and CHROME as in integrated-check.cjs.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const {chromium} = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')
const origin = 'https://course.invalid'
const root = __dirname
const types = {html:'text/html',js:'text/javascript',css:'text/css',webmanifest:'application/manifest+json',svg:'image/svg+xml',png:'image/png',mp3:'audio/mpeg'}
async function localOnly(route) {
  const url = new URL(route.request().url())
  const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1)
  if (url.origin !== origin || !/^(?:index\.html|[\w-]+\.(?:js|css|webmanifest)|(?:icons|audio|audio\/lesson)\/[\w-]+\.(?:svg|png|mp3))$/.test(file)) return route.abort()
  const full = path.join(root,file)
  if (!fs.existsSync(full)) return route.fulfill({status:404})
  return route.fulfill({path:full,contentType:types[file.split('.').pop()]})
}
async function main() {
  const browser = await chromium.launch({executablePath:process.env.CHROME})
  const page = await browser.newPage({serviceWorkers:'block'})
  page.setDefaultTimeout(15000)
  const errors = []
  page.on('pageerror',e=>errors.push(e.message))
  try {
    await page.route('**/*',localOnly)
    await page.goto(origin)
    await page.waitForFunction(()=>ready)
    const info = await page.evaluate(()=>{
      const lessonKeys = new Set(Course.flatMap(p=>p.units.flatMap(u=>[
        u.example,...u.questions.flatMap(q=>[q.audio,...(q.skill==='speaking'?q.answers:[])])
      ])))
      const lessons = Object.entries(CourseAudio)
      const vocab = [...nativeReadings]
      const catalog = Ear._test.catalog(genki,nativeReadings)
      return {lessons,vocab,unmatched:lessons.filter(([text])=>!lessonKeys.has(text)),
        catalog:catalog.map(({id,word})=>[id,word[0]])}
    })
    assert.deepEqual(info.unmatched,[],'Lesson recording without matching prompt')
    const files = [...new Set([...info.lessons.map(([,file])=>file),...info.vocab.map(([,id])=>'audio/'+id+'.mp3')])]
    assert.equal(files.length,info.lessons.length+new Set(info.vocab.map(([,id])=>id)).size)
    for (const [,id] of info.vocab) assert.match(id,/^ja\d{3}$/)
    for (const [id,word] of info.catalog) assert(info.vocab.some(([w,i])=>w===word&&i===id))
    const disk = [...fs.readdirSync(path.join(root,'audio')).filter(f=>f.endsWith('.mp3')).map(f=>'audio/'+f),
      ...fs.readdirSync(path.join(root,'audio/lesson')).filter(f=>f.endsWith('.mp3')).map(f=>'audio/lesson/'+f)]
    assert.deepEqual(files.slice().sort(),disk.sort(),'Unmapped or missing audio')
    // Decode the entire file and start actual HTML audio playback for every asset.
    // Pause once playback starts, avoiding a full real-time listening session.
    const results = await page.evaluate(async files=>{
      const context = new AudioContext()
      const failures = []
      let decoded=0, played=0
      for (let i=0;i<files.length;i+=8) {
        await Promise.all(files.slice(i,i+8).map(async file=>{
          let player
          try {
            const response = await fetch(file)
            if (!response.ok) throw Error('HTTP '+response.status)
            const buffer = await response.arrayBuffer()
            const audio = await context.decodeAudioData(buffer)
            if (!audio.duration || !audio.length) throw Error('Empty decoded audio')
            decoded++
            player = new Audio(file)
            player.muted = true
            await player.play()
            if (player.paused || !player.currentSrc) throw Error('Playback did not start')
            played++
          } catch (error) { failures.push([file,error.message]) }
          finally { if(player){player.pause();player.removeAttribute('src');player.load()} }
        }))
      }
      await context.close()
      return {decoded,played,failures}
    },files)
    assert.deepEqual(results.failures,[])
    assert.equal(results.decoded,files.length)
    assert.equal(results.played,files.length)
    console.log('PASS full decode and playback start',JSON.stringify({lessons:info.lessons.length,vocabulary:info.vocab.length,catalog:info.catalog.length,...results}))
    // Exercise the actual listening lab with one selected bundled word.
    await page.locator('[data-act=course]').click()
    await page.locator('[data-path=tools]').click()
    await page.locator('[data-path=listening]').click()
    const dialog = page.locator('dialog.ear')
    await dialog.waitFor()
    await dialog.locator('[data-act=start]').click()
    await page.evaluate(()=>{
      const original = HTMLMediaElement.prototype.play
      window.testPlayback = []
      HTMLMediaElement.prototype.play = function(...args) {
        testPlayback.push(this.src)
        this.muted=true
        return original.apply(this,args)
      }
    })
    await dialog.locator('[data-act=play]').click()
    await dialog.locator('form').waitFor({timeout:30000})
    const source = await page.evaluate(()=>testPlayback[0])
    assert(info.vocab.some(([,id])=>source.endsWith('/audio/'+id+'.mp3')))
    await dialog.locator('[data-act=end]').click()
    await dialog.locator('[data-act=setup]').click()
    // A rejected playback must offer a skip and must not score an answer.
    await dialog.locator('[data-act=start]').click()
    await page.evaluate(()=>{HTMLMediaElement.prototype.play=function(){return Promise.reject(Error('Synthetic failure'))}})
    await dialog.locator('[data-act=play]').click()
    await dialog.getByText('Recording unavailable or interrupted. No answer scored.').waitFor()
    assert.equal(await dialog.locator('form').count(),0)
    await dialog.locator('[data-act=skip]').click()
    await dialog.locator('[data-act=end]').click()
    await dialog.locator('[data-act=close]').click()
    assert.equal(await page.evaluate(()=>data.ear.events.length),0)
    assert.deepEqual(errors,[])
    console.log('PASS active lab source is bundled vocabulary; rejected playback and skip earn no score')
    console.log('Pronunciation and semantic accuracy require human listening. Playback was muted and stopped after start.')
  } finally { await browser.close() }
}
main().catch(error=>{console.error(error);process.exitCode=1})
