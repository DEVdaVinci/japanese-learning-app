(() => {
  'use strict'
  const packaged = location.hostname === 'kotoba.invalid' || !!window.LessonSpeech
  const supported = !packaged && window.isSecureContext && 'serviceWorker' in navigator && /^https?:$/.test(location.protocol)
  let promptEvent
  let registration
  let dialog
  let working = false
  let restartNeeded = false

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

  function request(worker, action, withAudio) {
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
      worker.postMessage({action, withAudio}, [channel.port2])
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
          #course-packs input{accent-color:var(--ink);width:18px;height:18px}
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
        <dl id="pack-count" hidden>
          <div><dt>Course version</dt><dd id="pack-version"></dd></div>
          <div><dt>Course files</dt><dd id="pack-files"></dd></div>
          <div><dt>Vocabulary recordings</dt><dd id="pack-audio"></dd></div>
          <div id="pack-examples"><dt>Synthetic Japanese clips</dt><dd id="pack-synthetic"></dd></div>
        </dl>
        <div id="pack-controls" hidden>
          <fieldset>
            <legend>Save for offline study</legend>
            <label><input type="radio" name="course-pack" value="lessons">Lessons only</label>
            <label><input type="radio" name="course-pack" value="full" checked aria-describedby="pack-detail">Lessons and recordings</label>
            <p class="small" id="pack-detail">Includes vocabulary recordings and synthetic Japanese speech for lessons. Synthetic pronunciation is unverified.</p>
          </fieldset>
          <div class="actions">
            <button class="primary" id="pack-save">Save pack</button>
            <button class="secondary" id="pack-check">Check cache</button>
            <button class="secondary" id="pack-updates">Check for updates</button>
            <button class="secondary" id="pack-restart" hidden>Restart app</button>
          </div>
          <p class="small">Save to repair the current version or download a newer one. Lessons only removes saved recordings. Restart after saving to load updates.</p>
          <div class="actions"><button class="secondary" id="pack-install" hidden>Install app</button></div>
          <p class="small" id="pack-tip">To install, use your browser’s Install app or Add to Home Screen option when available. Clearing site data removes offline files and study history.</p>
        </div>`
      document.body.append(dialog)
    }
    const get = id => dialog.querySelector('#pack-' + id)
    get('close').onclick = () => dialog.close()
    dialog.showModal()
    if (packaged || !supported) {
      get('status').textContent = packaged
        ? 'Lessons and recordings are included in the Android app. Install an app update to get a new course.'
        : 'Open the web app over HTTPS in a browser with service worker support to download a pack.'
      return
    }
    get('controls').hidden = false
    get('install').hidden = !promptEvent
    get('install').onclick = async () => {
      if (!promptEvent) return
      const event = promptEvent
      promptEvent = null
      get('install').hidden = true
      try { await event.prompt() } catch { get('status').textContent = 'Use the browser menu to install.' }
    }
    get('restart').onclick = async () => {
      const reg = await registration
      if (!reg.waiting) return location.reload()
      navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), {once:true})
      reg.waiting.postMessage({action:'restart'})
    }

    async function inspect(action) {
      if (working) return
      working = true
      const save = action === 'save'
      const full = dialog.querySelector('[value="full"]')
      const controls = dialog.querySelectorAll('fieldset, #pack-save, #pack-check, #pack-restart, #pack-updates')
      controls.forEach(control => control.disabled = true)
      get('status').textContent = save ? 'Downloading the latest course…' : 'Checking offline files…'
      try {
        const reg = await registration
        if ((save || action === 'updates') && !reg.installing) await reg.update()
        await waitForInstall(reg)
        const worker = reg.waiting || reg.active
        if (!worker) throw Error('Offline setup failed. Reconnect and try again.')
        const result = await request(worker, action, full.checked)
        restartNeeded ||= save || !!reg.waiting
        get('restart').hidden = !restartNeeded
        get('count').hidden = !!result.missing
        if (result.missing) {
          get('status').textContent = 'No offline files found. Save a pack to study offline.'
          return
        }
        full.checked = result.withAudio
        dialog.querySelector('[value="lessons"]').checked = !result.withAudio
        const complete = result.lessons === result.total && (!result.withAudio || result.audio === result.clips)
        get('version').textContent = result.version
        get('files').textContent = result.lessons + '/' + result.total
        get('audio').textContent = (result.audio - result.synthetic) + '/' + (result.clips - result.examples)
        get('examples').hidden = !result.examples
        get('synthetic').textContent = result.synthetic + '/' + result.examples
        get('status').textContent = complete
          ? (restartNeeded ? 'Pack saved. Restart when you finish your session.' :
            result.withAudio ? 'Lessons and audio are ready offline.' : 'Lessons are ready offline. Audio files need a connection.')
          : 'Missing ' + result.firstMissing + '. Save the pack again while online to repair it.'
        if (action === 'updates' && complete && !reg.waiting) {
          get('status').textContent = result.available === result.version
            ? 'The saved course is up to date.'
            : 'Version ' + result.available + ' is available. Save the pack to update.'
        }
      } catch (error) {
        get('status').textContent = /version/i.test(error.message)
          ? error.message
          : error.message + ' Check your connection and storage, then retry.'
        if (!(await registration.catch(() => null))?.active) registration = register()
      } finally {
        controls.forEach(control => control.disabled = false)
        working = false
      }
    }
    get('save').onclick = () => inspect('save')
    get('check').onclick = () => inspect('status')
    get('updates').onclick = () => inspect('updates')
    inspect('status')
  }
  window.Packs = { open }
})()
