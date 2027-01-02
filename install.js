(() => {
  'use strict'
  const packaged = location.hostname === 'kotoba.invalid' || !!window.LessonSpeech
  const supported = !packaged && window.isSecureContext && 'serviceWorker' in navigator && /^https?:$/.test(location.protocol)
  let promptEvent
  let registration
  let dialog
  let working = false
  let restartNeeded = false
  // The legacy page has no course-version meta tag. Its footer is rendered
  // after this script loads, so resolve its version when the dialog opens.
  function courseVersion() {
    return document.querySelector('meta[name="course-version"]')?.content ||
      document.querySelector('footer')?.textContent.match(/·\s*(\d+\.\d+\.\d+)/)?.[1]
  }

  // Listening compatibility only. A scoring change still waits for a restart.
  function accepts(required) {
    const installed = courseVersion()
    const compatible = ['0.5.2', '0.5.3', '0.5.4']
    return !required || required === installed ||
      (compatible.includes(installed) && compatible.includes(required) && compatible.indexOf(required) < compatible.indexOf(installed))
  }

  function requiredVersion() {
    return [data.course?.session, data.course?.assessment].find(activity =>
      /^\d+\.\d+\.\d+$/.test(activity?.courseVersion) && !accepts(activity.courseVersion))?.courseVersion
  }

  function activityInProgress() {
    const course = data.course
    const local = [course?.session, course?.assessment].some(activity =>
      activity && accepts(activity.courseVersion))
    return !!(data.run || local || data.research?.trials?.some(trial =>
      !trial.stopped && trial.end > Date.now() && trial.items.some(item => !item.test)))
  }

  function register() {
    const result = navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' })
    result.catch(() => {}) // The dialog offers a retry after a network failure.
    return result
  }

  if (supported) {
    registration = register()
    window.addEventListener('beforeinstallprompt', event => {
      event.preventDefault()
      promptEvent = event
      if (dialog) dialog.querySelector('#pack-install').hidden = false
    })
    window.addEventListener('appinstalled', () => {
      promptEvent = null
      if (dialog) dialog.querySelector('#pack-install').hidden = true
    })
  }

  function request(worker, action, options = {}) {
    return new Promise((resolve, reject) => {
      const channel = new MessageChannel()
      const timer = setTimeout(() => {
        channel.port1.close()
        reject(Error('The download is taking longer than expected. Check the pack again.'))
      }, 120000)
      channel.port1.onmessage = ({data}) => {
        clearTimeout(timer)
        channel.port1.close()
        if (data.error) reject(Error(data.error))
        else resolve(data)
      }
      worker.postMessage({action, ...options}, [channel.port2])
    })
  }

  function waitForInstall(reg) {
    const worker = reg.installing
    if (!worker) return
    return new Promise((resolve, reject) => {
      function check() {
        if (['installed', 'activated', 'redundant'].includes(worker.state)) {
          worker.removeEventListener('statechange', check)
          if (worker.state === 'redundant') reject(Error('Download failed. Check the connection and available space.'))
          else resolve()
        }
      }
      worker.addEventListener('statechange', check)
      check()
    })
  }

  // Build from the same examples and exact Japanese keys used by playback.
  // Only bundled words go to the worker, never a learner's imported lists.
  function lessonChoices() {
    const choices = new Map()
    for (const pack of [...Kana.charts, ...Course, ...(window.FieldTasks || [])]) {
      const paths = new Set()
      function include(text) {
        if (nativeReadings.has(text)) paths.add('audio/' + nativeReadings.get(text) + '.mp3')
        if (Object.hasOwn(CourseAudio, text)) paths.add(CourseAudio[text])
      }
      for (const unit of pack.units) {
        include(unit.example)
        for (const question of unit.questions) {
          include(question.audio)
          include(question.answers[0])
        }
      }
      const chapter = pack.id.match(/^lesson-(\d+)$/)
      if (chapter) {
        for (const group of genki[Number(chapter[1])-1]?.groups || []) {
          for (const [word] of group.words) include(word)
        }
      }
      if (paths.size) choices.set(pack.id, {title: pack.title, paths: [...paths]})
    }
    return choices
  }

  let upcomingId
  let pendingId
  let pauseReason = ''
  function pauseDownloads(reason) {
    pendingId = null
    pauseReason = reason
  }

  function connectionPause() {
    if (!navigator.onLine) return 'Automatic downloads are paused while offline.'
    const link = navigator.connection
    if (link?.saveData || ['cellular','bluetooth'].includes(link?.type) ||
        ['slow-2g','2g','3g'].includes(link?.effectiveType)) return 'Automatic downloads are paused on this connection.'
    return ''
  }

  function upcoming(id) {
    upcomingId = id
    if (!supported || !id || pendingId === id || working || dialog?.open) return
    const reason = connectionPause()
    if (reason) return pauseDownloads(reason)
    pendingId = id
    addLesson(id).catch(() => {
      pauseDownloads('The next lesson could not download. Check the connection and storage, then reopen the course.')
    })
  }

  async function addLesson(id) {
    const reg = await registration
    if (!reg.active || reg.installing || reg.waiting) {
      pendingId = null
      return
    }
    const status = await request(reg.active, 'status')
    if (!status.automatic || status.pending || status.firstMissing || status.selected.includes(id)) return
    const lesson = lessonChoices().get(id)
    if (!lesson) return
    const space = await navigator.storage?.estimate?.()
    // Staging temporarily holds both packs. Leave room for progress writes.
    if (space && space.quota - space.usage < status.bytes + 8 * 1024 * 1024) {
      return pauseDownloads('Automatic downloads are paused. Free up storage and reopen the course.')
    }
    if (id !== upcomingId || working || dialog?.open || reg.waiting || reg.installing) {
      pendingId = null
      return
    }
    const reason = connectionPause()
    if (reason) return pauseDownloads(reason)
    await request(reg.active, 'extend', {version:status.version, selection:{[id]:lesson.paths}})
    pauseReason = ''
  }

  function open() {
    if (dialog?.open) return
    if (!dialog) {
      dialog = document.createElement('dialog')
      dialog.id = 'course-packs'
      dialog.setAttribute('aria-labelledby', 'pack-title')
      dialog.innerHTML = `
        <style>
          #course-packs{width:min(94%,32rem);padding:clamp(18px,5vw,30px);border:1px solid var(--line);border-radius:18px;color:var(--ink);background:var(--paper)}
          #course-packs::backdrop{background:#102d2c88}
          #course-packs .line{gap:6px}
          #course-packs fieldset{border:1px solid var(--line);border-radius:12px;margin:16px 0;padding:8px 14px;min-width:0}
          #course-packs label{display:flex;align-items:center;gap:10px;min-height:44px;cursor:pointer}
          #course-packs input{accent-color:var(--ink);width:18px;height:18px;flex:none}
          #pack-choices{max-height:32vh;overflow:auto;overscroll-behavior:contain}
          #course-packs .actions{flex-wrap:wrap;margin:12px 0}
          #course-packs button:disabled{opacity:.6;cursor:wait}
          #pack-status{overflow-wrap:anywhere;margin:10px 0}
          #pack-count:not([hidden]){display:grid;gap:4px;background:var(--pale);padding:12px;border-radius:10px}
          #pack-count div:not([hidden]){display:flex;flex-wrap:wrap;justify-content:space-between;gap:4px 12px}
          #pack-count dd{margin:0;font-weight:600;font-variant-numeric:tabular-nums}
        </style>
        <div class="line"><span class="kicker">On this device</span><button id="pack-close" autofocus>Close</button></div>
        <h2 id="pack-title">Offline packs</h2>
        <p id="pack-status" role="status"></p>
        <p id="pack-activity" hidden></p>
        <p id="pack-required" hidden></p>
        <button class="secondary" id="pack-reinstall" hidden>Reinstall required course</button>
        <dl id="pack-count" hidden>
          <div><dt>Course version</dt><dd id="pack-version"></dd></div>
          <div><dt>Course files</dt><dd id="pack-files"></dd></div>
          <div><dt>Saved size</dt><dd id="pack-size"></dd></div>
          <div><dt>Vocabulary recordings</dt><dd id="pack-audio"></dd></div>
          <div id="pack-examples"><dt>Synthetic Japanese clips</dt><dd id="pack-synthetic"></dd></div>
        </dl>
        <div id="pack-controls" hidden>
          <fieldset>
            <legend>Save for offline study</legend>
            <label><input type="radio" name="course-pack" value="lessons">Lessons only</label>
            <label><input type="radio" name="course-pack" value="full" checked aria-describedby="pack-detail">Lessons and recordings</label>
            <label><input type="radio" name="course-pack" value="custom">All lessons with selected audio</label>
            <div id="pack-custom" hidden>
              <div id="pack-choices"></div>
              <label><input type="checkbox" id="pack-auto">Automatically add my next lesson’s audio</label>
              <p class="small" id="pack-paused" hidden></p>
              <p class="small">While studying online, the app keeps earlier downloads and adds the next lesson. Mobile data may be used if your browser can’t identify the connection. Downloads pause on reported cellular, slow or data-saving connections.</p>
            </div>
            <p class="small" id="pack-detail">Includes vocabulary recordings and synthetic Japanese speech for lessons. Synthetic pronunciation is unverified.</p>
          </fieldset>
          <div class="actions">
            <button class="primary" id="pack-save">Save pack</button>
            <button class="secondary" id="pack-check">Check cache</button>
            <button class="secondary" id="pack-updates">Check for updates</button>
            <button class="secondary" id="pack-restart" hidden>Restart app</button>
            <button class="secondary" id="pack-later" hidden>Use current version</button>
          </div>
          <p class="small">Saving removes unselected recordings. A new course stays separate until you restart. Earlier progress stays on this device.</p>
          <div class="actions"><button class="secondary" id="pack-install" hidden>Install app</button></div>
          <p class="small" id="pack-tip">To install, use your browser’s Install app or Add to Home Screen option when available. Clearing site data removes offline files and study history.</p>
        </div>`
      document.body.append(dialog)
    }
    const get = id => dialog.querySelector('#pack-' + id)
    get('close').onclick = () => dialog.close()
    dialog.showModal()
    const required = requiredVersion()
    get('required').hidden = !required
    if (required) {
      get('required').textContent = 'A saved activity needs course ' + required + '. ' + (packaged
        ? 'Use the matching Android release on the original device. Keep your backup until you finish.'
        : 'Reinstall that version if this site still offers it, or resume on the original device. Other lessons and your saved history remain available.')
    }
    if (packaged || !supported) {
      get('status').textContent = packaged
        ? 'Lessons and recordings are included in the Android app. Install an app update to get a new course.'
        : 'Open the web app over HTTPS in a browser with service worker support to download a pack.'
      return
    }
    get('controls').hidden = false
    const choices = lessonChoices()
    const custom = dialog.querySelector('[value="custom"]')
    const full = dialog.querySelector('[value="full"]')
    const lessons = dialog.querySelector('[value="lessons"]')
    const boxes = new Map()
    get('choices').replaceChildren()
    for (const [id, lesson] of choices) {
      const label = document.createElement('label')
      const box = document.createElement('input')
      box.type = 'checkbox'
      box.value = id
      label.append(box, lesson.title + ' (' + lesson.paths.length + ')')
      boxes.set(id, box)
      get('choices').append(label)
    }
    for (const radio of [full, lessons, custom]) {
      radio.onchange = () => { get('custom').hidden = !custom.checked }
    }
    dialog.onclose = () => {
      pendingId = null
      upcoming(upcomingId)
    }
    get('install').hidden = !promptEvent
    get('install').onclick = async () => {
      if (!promptEvent) return
      const event = promptEvent
      promptEvent = null
      get('install').hidden = true
      try { await event.prompt() } catch { get('status').textContent = 'Use the browser menu to install.' }
    }
    let installed
    get('later').onclick = () => dialog.close()
    get('restart').onclick = () => inspect('restart')
    get('reinstall').onclick = () => inspect('reinstall')

    function removingAudio() {
      if (full.checked || !installed?.audio) return false
      return installed.withAudio || installed.selected?.some(id => !custom.checked || !boxes.get(id)?.checked)
    }

    async function inspect(action) {
      if (working) return
      const restore = action === 'reinstall'
      const repair = action === 'repair'
      const save = action === 'save' || restore || repair
      const restart = action === 'restart'
      if (action === 'save' && removingAudio()) {
        if (activityInProgress()) {
          get('status').textContent = 'This change could remove recordings needed by an unfinished activity. Finish it first to keep its audio available.'
          return
        }
        if (!confirm('Remove unselected recordings from this device? Listening to them again will require a connection.')) return
      }
      working = true
      const controls = dialog.querySelectorAll('fieldset, #pack-save, #pack-check, #pack-restart, #pack-updates, #pack-reinstall')
      controls.forEach(control => control.disabled = true)
      get('status').textContent = save ? 'Downloading the latest course…' : 'Checking offline files…'
      try {
        const reg = await registration
        if ((save || action === 'updates') && !reg.installing) await reg.update()
        await waitForInstall(reg)
        const worker = reg.waiting || reg.active
        if (!worker) throw Error('Offline setup failed. Reconnect and try again.')
        if (restart) {
          await nextWrite
          if (!ready || busy || activityInProgress()) throw Error('Finish your activity before restarting the course.')
          await request(worker, 'restart', {version:installed.pending})
          if (worker.state === 'activated') location.reload()
          else navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), {once:true})
          return
        }
        const selection = {}
        if (custom.checked) {
          for (const [id, box] of boxes) {
            if (box.checked) selection[id] = choices.get(id).paths
          }
        }
        const result = await request(worker, action, restore || repair ? {version:restore ? required : installed.pending} : {
          withAudio:full.checked, selection, automatic:custom.checked && get('auto').checked
        })
        installed = result
        restartNeeded = !!result.pending || !!reg.waiting
        const paused = activityInProgress()
        get('restart').hidden = !restartNeeded || paused || !!result.pendingMissing
        get('later').hidden = !restartNeeded
        get('reinstall').hidden = !required || !!result.pending
        if (required) get('reinstall').textContent = 'Reinstall version ' + required
        get('activity').hidden = !restartNeeded || !paused
        get('activity').textContent = 'An unfinished activity uses the current questions, scoring rules and recordings. Finish it or end the experiment to enable Restart app.'
        get('count').hidden = !!result.missing
        if (result.missing) {
          get('status').textContent = 'No offline files found. Save a pack to study offline.'
          return
        }
        full.checked = result.withAudio
        const selected = result.selected || []
        custom.checked = !!(selected.length || result.automatic)
        lessons.checked = !result.withAudio && !custom.checked
        get('custom').hidden = !custom.checked
        get('auto').checked = !!result.automatic
        get('paused').textContent = connectionPause() || pauseReason
        get('paused').hidden = !result.automatic || !get('paused').textContent
        for (const [id, box] of boxes) box.checked = selected.includes(id)
        const complete = !result.firstMissing
        get('version').textContent = result.version
        get('files').textContent = result.lessons + '/' + result.total
        get('size').textContent = result.bytes ? (result.bytes / 1048576).toFixed(1) + ' MiB' : 'Unknown'
        get('audio').textContent = (result.audio - result.synthetic) + '/' + (result.clips - result.examples)
        get('examples').hidden = !result.examples
        get('synthetic').textContent = result.synthetic + '/' + result.examples
        get('status').textContent = complete
          ? (result.pending ? 'Version ' + result.pending + ' is saved. You’re using ' + result.version + ' until you restart.' :
            restartNeeded ? 'Pack saved. Restart when you finish your session.' :
            save ? 'Pack saved. Your audio choices are ready offline.' :
            result.withAudio ? 'Lessons and audio are ready offline.' :
            selected.length ? 'Lessons and selected audio are ready offline.' : 'Lessons are ready offline. Audio files need a connection.')
          : 'Missing ' + result.firstMissing + '. Save the pack again while online to repair it.'
        if (result.pendingMissing) {
          get('status').textContent = 'Update ' + result.pending + ' is missing ' + result.pendingMissing + '. Reconnect and choose Repair update. Your current lessons are still saved.'
        } else if (action === 'updates' && complete && !restartNeeded) {
          get('status').textContent = result.available === result.version
            ? 'The saved course is up to date.'
            : 'Version ' + result.available + ' is available. Save the pack to update.'
        }
      } catch (error) {
        get('status').textContent = restart || /version/i.test(error.message)
          ? error.message
          : error.message + ' Check your connection and storage, then retry.'
        if (!(await registration.catch(() => null))?.active) registration = register()
      } finally {
        controls.forEach(control => control.disabled = false)
        get('save').disabled = !!installed?.pending && !installed.pendingMissing
        get('save').textContent = installed?.pendingMissing ? 'Repair update' : 'Save pack'
        dialog.querySelector('fieldset').disabled = !!installed?.pending
        working = false
      }
    }
    get('save').onclick = () => inspect(installed?.pendingMissing ? 'repair' : 'save')
    get('check').onclick = () => inspect('status')
    get('updates').onclick = () => inspect('updates')
    inspect('status')
  }
  window.Packs = { open, upcoming, accepts, get version() { return courseVersion() } }
})()
