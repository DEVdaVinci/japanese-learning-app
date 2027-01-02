// Disposable Chromium profile. Set PLAYWRIGHT_CORE and CHROME as for playback-check.cjs.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const {chromium} = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')

async function main() {
  const browser = await chromium.launch({executablePath:process.env.CHROME})
  try {
    const context = await browser.newContext({serviceWorkers:'block'})
    const origin = 'https://personal-audio.invalid'
    const errors = []
    const requests = []
    await context.route('**/*',route => {
      const url = new URL(route.request().url())
      const file = url.pathname.slice(1) || 'index.html'
      if (url.origin !== origin || !/^(?:index\.html|[\w-]+\.(?:js|css|webmanifest)|icons\/[\w-]+\.(?:png|svg))$/.test(file))
        return route.abort()
      const full = path.join(__dirname,file)
      if (!fs.existsSync(full)) return route.fulfill({status:404})
      return route.fulfill({path:full})
    })
    const page = await context.newPage()
    page.setDefaultTimeout(10000)
    page.on('pageerror',error => errors.push(error.message))
    let allow = false
    page.on('dialog',dialog => allow ? dialog.accept() : dialog.dismiss())
    const lab = page.locator('dialog.ear')
    const action = id => lab.locator('[data-act="'+id+'"]')
    const select = lab.locator('[name=prompt]')
    const keep = lab.locator('input[name=keep]')
    const optIn = lab.locator('input[name=tag]')
    const label = name => lab.locator('input[name="'+name+'"]')
    const filter = name => lab.locator('[name="filter-'+name+'"]')
    const speaker = 'Voice A <img src=invalid>'
    async function describeClip(alias,accent,style) {
      assert.equal(await optIn.isChecked(),false)
      assert.equal(await label('speaker').isVisible(),false)
      await optIn.check()
      await label('speaker').fill(alias)
      await label('accent').fill(accent)
      await label('style').fill(style)
    }
    const empty = lab.getByText('No personal clips saved.',{exact:true})
    const upload = lab.locator('input[type=file]')
    async function open(profile) {
      await page.goto(origin)
      await page.waitForFunction(() => ready && window.Ear)
      return page.evaluate(profile => {
        const [target] = Ear._test.catalog(genki,nativeReadings)
        const ja = target.word[0]
        const list = gloss => ({name:gloss,words:[[ja,gloss]]})
        const lists = profile === 'none' ? [] : [list('Other gloss')]
        if (profile === 'both') lists.push(list(target.word[1]))
        // Every reload represents a fresh study profile in the same installation.
        window.synthetic = {lists,ear:{events:[],contacts:{}},playbackLog:[],previews:[],sessions:[]}
        window.snapshot = JSON.stringify(synthetic)
        window.writes = 0
        window.openLab = () => Ear.open({data:synthetic,save:()=>{writes++}})
        const original = HTMLMediaElement.prototype.play
        HTMLMediaElement.prototype.play = function() {
          window.latestClip = this
          this.muted = true
          return original.call(this)
        }
        openLab()
        return {ja,id:target.id,meaning:target.word[1]}
      },profile)
    }
    async function personal() {
      await action('references').click()
      await lab.locator('summary').click()
    }
    async function play(rate) {
      await lab.locator('[name=speed]').selectOption(rate === 1 ? 'original' : 'slow')
      await page.evaluate(() => { window.latestClip = null })
      await action('preview').click()
      await page.waitForFunction(rate => latestClip?.currentTime > 0 && latestClip.playbackRate === rate,rate)
      assert.equal(await page.evaluate(() => latestClip.src.startsWith('blob:')),true)
      await action('silence').click()
      assert.equal(await page.evaluate(() => latestClip.paused),true)
    }
    async function noProfileWrites() {
      assert.equal(await page.evaluate(() => writes),0)
      assert.equal(await page.evaluate(() => JSON.stringify(synthetic) === snapshot),true)
      assert.deepEqual(errors,[])
    }
    async function checkFresh(expected) {
      // The initial mix is always eligible once personal history has loaded.
      await page.waitForFunction(() => document.querySelector('dialog.ear [data-act=start]')?.disabled === false)
      await lab.locator('[name=source]').selectOption('1')
      await lab.locator('[name=priority]').selectOption('new')
      assert.equal(await action('start').isEnabled(),expected)
    }

    const {ja,id,meaning} = await open('both')
    // Exercise Chromium's MP3 decoder using a local bundled file and a synthetic prompt.
    const mp3 = {name:'fixture.mp3',mimeType:'audio/mpeg',
      buffer:fs.readFileSync(path.join(__dirname,'audio',id+'.mp3'))}
    page.on('request',req => { if (!req.url().startsWith('blob:')) requests.push(req.url()) })
    await personal()
    await empty.waitFor()
    await select.selectOption('1')
    await upload.setInputFiles(mp3)
    assert.ok(await action('keep').isDisabled())
    await describeClip('Discard alias','Discard accent','Discard style')
    await play(1)
    await play(0.75)
    await empty.waitFor()
    await keep.check()
    await action('keep').click() // Decline the separate storage confirmation.
    assert.equal(await action('load').count(),0)
    await action('close').click()
    await lab.waitFor({state:'detached'})
    await noProfileWrites()
    assert.deepEqual(requests,[])

    await open('both')
    await personal()
    await empty.waitFor()
    await select.selectOption('1')
    await upload.setInputFiles(mp3)
    await describeClip(speaker,'Unverified sample','Interview')
    await play(1)
    await play(0.75)
    await keep.check()
    allow = true
    await action('keep').click()
    await action('load').waitFor()
    assert.match(await lab.locator('.stored').innerText(),/2 playback starts.*0\.75×/)
    assert.equal(await lab.locator('.stored img').count(),0)
    assert.equal(await filter('speaker').locator('option').count(),2)
    assert.equal(await filter('speaker').innerText().then(text=>text.includes('Discard alias')),false)
    await noProfileWrites()

    await open('both')
    await checkFresh(false)
    await personal()
    await action('load').click()
    await action('preview').waitFor()
    assert.equal(await select.inputValue(),'1')
    assert.ok(await optIn.isChecked())
    assert.equal(await label('speaker').inputValue(),speaker)
    assert.equal(await label('accent').inputValue(),'Unverified sample')
    assert.equal(await label('style').inputValue(),'Interview')
    assert.ok((await lab.locator('.preview').innerText()).includes(ja+' · '+meaning))
    await play(1)
    await lab.getByText(/3 playback starts/).waitFor()
    await select.selectOption('0')
    assert.equal(await action('preview').count(),0)
    assert.equal(await keep.isChecked(),false)
    assert.equal(await optIn.count(),0)
    // A second synthetic clip has a different alias and no known accent.
    await upload.setInputFiles(mp3)
    await describeClip('Voice B','','Casual')
    await keep.check()
    await action('keep').click()
    await lab.locator('.stored .report').nth(1).waitFor()
    assert.equal(await action('load').count(),2)
    await filter('speaker').selectOption({label:speaker})
    assert.equal(await action('load').count(),1)
    assert.match(await lab.locator('.stored').innerText(),/Interview/)
    assert.doesNotMatch(await lab.locator('.stored').innerText(),/Casual/)
    await filter('style').selectOption({label:'Casual'})
    await lab.getByText(/No matching clips/).waitFor()
    await filter('speaker').selectOption('0')
    await filter('accent').selectOption({label:'Unknown'})
    assert.equal(await action('load').count(),1)
    await action('load').click()
    await action('preview').waitFor()
    assert.equal(await select.inputValue(),'0')
    assert.equal(await label('speaker').inputValue(),'Voice B')
    await play(0.75)
    await lab.getByText(/1 playback starts/).waitFor()
    assert.match(await lab.locator('.stored').innerText(),/1× · 0.*0\.75× · 1/)
    await action('remove').scrollIntoViewIfNeeded()
    await action('remove').click()
    await lab.getByText(/3 playback starts/).waitFor()
    assert.match(await lab.locator('.stored').innerText(),/1× · 2.*0\.75× · 1/)
    await noProfileWrites()

    // A recent private play also blocks delayed credit in a mixed assessment.
    // The public result can describe the lesson recording, never the private file.
    await action('setup').click()
    await page.evaluate(id => {
      synthetic.ear.events.push({id,skill:'kana',at:Date.now()-2*86400000,ok:true})
    },id)
    await lab.locator('[name=mode]').selectOption('assessment')
    await lab.locator('[name=skill]').selectOption('kana')
    await lab.locator('[name=priority]').selectOption('due')
    assert.equal(await action('start').isEnabled(),false)
    await lab.locator('[name=priority]').selectOption('mixed')
    await page.route(origin+'/audio/'+id+'.mp3',route => route.fulfill({body:mp3.buffer,contentType:'audio/mpeg'}))
    await action('start').click()
    await action('play').click()
    await lab.locator('input[name=kana]').fill(ja)
    await lab.locator('button[type=submit]').click()
    const score = await page.evaluate(() => synthetic.ear.events.at(-1))
    assert.equal(score.ok,true)
    assert.equal(score.delayed,false,'Mixed assessment credited a just-replayed prompt as delayed')
    assert.equal(score.priorClip,false)
    assert.doesNotMatch(JSON.stringify(score),/Voice A|Interview|Unverified sample|accent|speaker/i)
    assert.doesNotMatch(JSON.stringify(score),/fixture|mp3|reference|blob|private/i)
    assert.deepEqual(errors,[])

    // Same Japanese spelling, different meaning. A removed prompt can still be deleted.
    await open('other')
    await checkFresh(true)
    await personal()
    await action('remove').waitFor()
    assert.equal(await action('load').count(),0)
    assert.ok(!(await lab.locator('.stored').innerText()).includes(meaning))
    assert.doesNotMatch(await lab.innerText(),/Voice A|Interview|Unverified sample/)
    assert.equal(await filter('speaker').count(),0)
    assert.equal(await lab.getByText(/playback starts/).count(),0)
    await open('none')
    await personal()
    await action('remove').waitFor()
    assert.equal(await action('load').count(),0)
    assert.equal(await select.count(),0)
    await action('remove').click()
    await empty.waitFor()
    await noProfileWrites()

    // Removing the private record must clear its scheduling effect on reopen.
    await open('both')
    await checkFresh(true)
    await personal()
    await empty.waitFor()
    // Replacement and removal must also update the *open* lab without a reload.
    async function saveSynthetic(heard) {
      await select.selectOption('1')
      await upload.setInputFiles(mp3)
      if (heard) await play(1)
      await keep.check()
      await action('keep').click()
      await lab.getByText(heard ? /1 playback starts/ : /0 playback starts/).waitFor()
      await action('setup').click()
      assert.equal(await action('start').isEnabled(),!heard)
      await personal()
    }
    await saveSynthetic(true)
    await saveSynthetic(false)
    await saveSynthetic(true)
    await action('remove').click()
    await empty.waitFor()
    await action('setup').click()
    assert.ok(await action('start').isEnabled())
    await noProfileWrites()
    console.log('PASS local MP3 opt-in, exact pair, learner labels and filters, rates, private history, mixed delay, replacement and removal')
  } finally { await browser.close() }
}
main().catch(error => { console.error(error); process.exitCode = 1 })
