/* Voice recordings use their own local database, separate from study history. */
;(() => {
  'use strict'
  const DAY = 86400000, MB = 1048576
  const defaults = { days: 30, maxMB: 100, rule: 'all' }
  const rules = ['all', 'first', 'milestone']
  const settingsFor = s => ({
    days: Number.isInteger(+s?.days) && +s.days >= 1 && +s.days <= 3650 ? +s.days : defaults.days,
    maxMB: Number.isInteger(+s?.maxMB) && +s.maxMB >= 1 && +s.maxMB <= 1000 ? +s.maxMB : defaults.maxMB,
    rule: rules.includes(s?.rule) ? s.rule : defaults.rule
  })
  const same = (a, b) => a.prompt === b.prompt && a.skill === b.skill
  const expired = (r, s, now) => !r.milestone && r.created <= now - s.days * DAY
  const size = rows => rows.reduce((n, r) => n + (r.bytes ?? r.blob?.size ?? 0), 0)
  const reason = (rows, s, take) => {
    if (!take.blob?.size) return 'The recording is empty.'
    if (s.rule === 'milestone' && !take.milestone) return 'Only takes marked as milestones can be saved with this rule.'
    if (s.rule === 'first' && rows.some(r => same(r, take))) return 'The first take for this prompt and skill is already saved.'
    if (size(rows) + take.blob.size > s.maxMB * MB) return 'Storage limit reached. Delete takes or increase the limit.'
    return ''
  }
  const newest = (a, b) => b.created - a.created || b.id - a.id
  function comparison(rows, target, preset) {
    const gap = preset === 'week' ? 7 * DAY : preset === 'month' ? 30 * DAY : 0
    let match
    for (const row of rows) {
      if (!same(row, target) || newest(row, target) <= 0 || target.created - row.created < gap) continue
      if (preset === 'milestone' && !row.milestone) continue
      if (preset === 'linked' && row.id !== target.reference) continue
      if (!match || (preset === 'first' ? newest(row, match) > 0 : newest(row, match) < 0)) match = row
    }
    return match
  }
  // Keep the audio behind saved comparisons until the user resolves those links.
  function retention(rows, settings, now) {
    const links = new Map(), remove = [], risk = [], soon = []
    for (const row of rows) {
      if (!row.milestone || !row.reference) continue
      if (!links.has(row.reference)) links.set(row.reference, [])
      links.get(row.reference).push(row)
    }
    for (const row of rows) {
      if (expired(row, settings, now)) {
        if (links.has(row.id)) risk.push(row)
        else remove.push(row)
      } else if (!links.has(row.id) && expired(row, settings, now + 7 * DAY)) {
        soon.push(row)
      }
    }
    return { links, remove, risk, soon }
  }

  const metadata = ({ blob, ...row }) => ({ ...row, bytes: blob?.size || 0 })
  function openDB() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open('jla-voice', 2)
      let blocked = false
      req.onupgradeneeded = event => {
        const db = req.result
        const catalog = db.createObjectStore('catalog', { keyPath: 'id' })
        if (event.oldVersion === 0) {
          db.createObjectStore('takes', { keyPath: 'id', autoIncrement: true })
          db.createObjectStore('settings')
          return
        }
        // Index v1 audio once, without copying its bytes into the library listing.
        const cursor = req.transaction.objectStore('takes').openCursor()
        cursor.onsuccess = () => {
          if (!cursor.result) return
          catalog.put(metadata(cursor.result.value))
          cursor.result.continue()
        }
      }
      req.onsuccess = () => blocked ? req.result.close() : resolve(req.result)
      req.onerror = () => reject(req.error)
      req.onblocked = () => { blocked = true; reject(new Error('Storage blocked')) }
    })
  }
  // Read the current rules and metadata inside the same transaction as each change.
  function update(db, work) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(['takes', 'catalog', 'settings'], 'readwrite')
      const takes = tx.objectStore('takes'), catalog = tx.objectStore('catalog')
      const preferences = tx.objectStore('settings')
      const all = catalog.getAll(), prefs = preferences.get('preferences')
      let result
      tx.oncomplete = () => resolve(result)
      tx.onabort = () => reject(tx.error || new Error('Storage update failed'))
      prefs.onsuccess = () => {
        const rows = all.result, settings = settingsFor(prefs.result)
        const change = (row, values) => {
          Object.assign(row, values)
          catalog.put(row)
          const request = takes.get(row.id)
          request.onsuccess = () => {
            if (!request.result) { tx.abort(); return }
            takes.put({ ...request.result, ...values })
          }
        }
        const add = take => {
          const request = takes.add(take)
          request.onsuccess = () => {
            const entry = { ...metadata(take), id: request.result }
            catalog.add(entry)
            rows.push(entry)
          }
        }
        const remove = row => {
          takes.delete(row.id)
          catalog.delete(row.id)
        }
        try {
          const context = { rows, settings, preferences, change, add, remove }
          const message = work(context)
          result = { rows: context.rows, settings, message }
        } catch (error) { tx.abort(); reject(error) }
      }
    })
  }
  function cleanup({ rows, settings, remove }, now) {
    const plan = retention(rows, settings, now)
    for (const row of plan.remove) remove(row)
    const ids = new Set(plan.remove.map(r => r.id))
    return rows.filter(r => !ids.has(r.id))
  }
  function microphoneError(error) {
    if (['NotAllowedError', 'SecurityError'].includes(error?.name))
      return 'Microphone access denied. Allow microphone access in the app or site settings, then choose Record again.'
    if (error?.name === 'NotFoundError') return 'No microphone found. Connect one and try again.'
    if (error?.name === 'NotReadableError') return 'Microphone busy. Close other recording apps and try again.'
    return 'Recording failed. Check microphone access and try again.'
  }

  let active
  async function open(options = {}) {
    if (active) { active.focus(); return }
    const prompt = typeof options.prompt === 'string' ? options.prompt : ''
    const skill = typeof options.skill === 'string' ? options.skill : ''
    const dialog = document.createElement('dialog')
    dialog.className = 'voice-dialog'
    dialog.setAttribute('aria-labelledby', 'voice-title')
    dialog.innerHTML = `
      <style>
        .voice-dialog{width:min(700px,calc(100% - 24px));max-height:90vh;overflow:auto;
          border:1px solid #b7c5bd;border-radius:16px;background:#fffefa;color:#183837;
          padding:0 clamp(12px,4vw,24px) 24px;font:16px/1.5 "Segoe UI",sans-serif;overflow-wrap:anywhere}
        .voice-dialog::backdrop{background:#102b29aa}
        .voice-dialog .top{position:sticky;top:0;background:#fffefa;z-index:1;padding:10px 0;border-bottom:1px solid #d7dfd6}
        .voice-dialog .top .row{justify-content:space-between;margin:0}
        .voice-dialog h2,.voice-dialog h3{margin:0}
        .voice-dialog button,.voice-dialog summary,.voice-dialog input[type=number]{min-height:44px;border:1px solid #9bb1a6;
          border-radius:8px;padding:8px 12px;background:#edf4ef;cursor:pointer}
        .voice-dialog button.primary{background:#183837;color:white}
        .voice-dialog button:disabled{opacity:.6;cursor:default}
        .voice-dialog button,.voice-dialog input,.voice-dialog select,.voice-dialog audio{max-width:100%}
        .voice-dialog :focus-visible{outline:3px solid #ad4228;outline-offset:2px}
        .voice-dialog .row{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:12px 0}
        .voice-dialog label{display:block;margin:10px 0}
        .voice-dialog input[type=number]{width:7em;background:white}
        .voice-dialog input[type=checkbox]{width:20px;height:20px;vertical-align:middle}
        .voice-dialog li,.voice-dialog section{border-bottom:1px solid #d7dfd6;padding:14px 0}
        .voice-dialog ul{padding:0;list-style:none}
        .voice-dialog .notice{background:#f1e8d6;padding:12px;border-radius:8px;margin:12px 0}
        .voice-dialog .status{color:#183837}
        .voice-dialog audio{width:100%;margin-top:8px}
        .voice-dialog details{margin-top:12px}
      </style>
      <div class="top"><div class="row"><h2 id="voice-title">Voice practice</h2><button data-action="close">Close</button></div>
        <p class="status" role="status" aria-live="polite" aria-atomic="true"></p></div>
      <p class="notice">Only Record starts the microphone. Saved audio stays in separate local storage.
        Anyone using this browser profile can hear it. Clearing site data removes it.</p>
      <section class="practice">
        <h3>Compare your voice</h3><p class="prompt"></p><p class="example" lang="ja"></p>
        <div class="row"><button data-action="model">Play model</button>
          <button class="primary" data-action="record">Record</button>
          <button data-action="cancel" hidden>Cancel microphone request</button>
          <button data-action="stop" disabled>Stop recording</button></div>
        <p>Listen and compare by ear. Recording stops after two minutes or when you leave the app.</p>
        <audio class="preview" controls aria-label="Your current recording" hidden></audio>
        <label>Optional self-rating <select class="rating"><option value="">No rating</option>
          <option value="1">1 — Needs practice</option><option value="2">2 — Getting there</option>
          <option value="3">3 — Satisfied</option></select></label>
        <label><input type="checkbox" class="milestone"> Keep this take as a milestone until I delete it</label>
        <div class="row"><button data-action="save" disabled>Save take locally</button>
          <button data-action="discard" disabled>Discard preview</button>
          <button data-action="practice">Log practice and discard audio</button></div>
      </section>
      <section><h3 tabindex="-1" class="library">Recording library</h3>
        <p class="usage"></p><progress aria-label="Recording space used" value="0" max="1"></progress>
        <p class="risk notice" hidden></p>
        <label>Show recordings <select class="filter"><option value="all">All recordings</option>
          <option value="current">Current prompt and skill</option><option value="milestone">Milestones</option>
          <option value="soon">Expiring within a week</option>
          <option value="risk">Expired comparison sources</option></select></label>
        <label>Compare with an earlier take for the same prompt and skill
          <select class="preset"><option value="previous">Previous take</option><option value="first">First saved take</option>
            <option value="milestone">Previous milestone</option><option value="week">At least a week earlier</option>
            <option value="month">At least 30 days earlier</option><option value="linked">Saved comparison</option></select></label>
        <div class="players" hidden><h4 tabindex="-1">Listen side by side</h4><div class="tracks"></div>
          <button data-action="clear">Close player</button></div>
        <ul class="list"></ul><button data-action="more" hidden>Show more recordings</button>
      </section>
      <details><summary>Retention and milestone rules</summary>
        <p>Routine takes expire when you open the library or apply settings. Milestones and their saved comparison sources
          stay until you remove them. The storage limit blocks new saves without deleting existing audio.</p>
        <label>Keep routine takes for days <input class="days" type="number" min="1" max="3650" step="1"></label>
        <label>Maximum storage in MiB <input class="max" type="number" min="1" max="1000" step="1"></label>
        <label>Save rule <select class="rule"><option value="all">Every saved take</option>
          <option value="first">First take per prompt and skill</option><option value="milestone">Milestones only</option></select></label>
        <button data-action="settings" disabled>Apply retention settings</button>
      </details>`
    document.body.append(dialog)
    active = dialog
    const $ = s => dialog.querySelector(s), button = name => $('[data-action="' + name + '"]')
    const status = text => { $('.status').textContent = text }
    $('.practice').hidden = !prompt
    $('.prompt').textContent = prompt
    $('.example').textContent = typeof options.example === 'string' && options.example ? 'Example · ' + options.example : ''
    $('.filter').querySelector('[value=current]').disabled = !prompt
    if (prompt) $('.filter').value = 'current'

    let db, rows = [], settings = defaults, closed = false, busy = false, capture, blob
    let pageSize = 12, playback = 0
    function controls() {
      button('record').disabled = !!capture || busy
      // Android pauses for the permission dialog and clicks an enabled Stop.
      button('cancel').hidden = !capture || !!capture.recorder
      button('model').disabled = !!capture || typeof options.play !== 'function'
      button('save').disabled = !db || !blob || busy || !!capture
      button('practice').disabled = !!capture || busy
      button('discard').disabled = !!capture || busy || $('.preview').hidden
      button('settings').disabled = !db || busy || !!capture
      for (const el of dialog.querySelectorAll('.list button')) el.disabled = busy || !!capture
    }
    function release(audio) {
      audio.pause()
      if (audio.src) URL.revokeObjectURL(audio.src)
      audio.removeAttribute('src')
      audio.load()
      audio.hidden = true
    }
    function clearPlayer() {
      playback++
      for (const audio of dialog.querySelectorAll('.tracks audio')) release(audio)
      $('.tracks').replaceChildren()
      $('.players').hidden = true
    }
    function discard() {
      release($('.preview'))
      blob = null
      $('.rating').value = ''
      $('.milestone').checked = false
      controls()
    }
    function stopTracks(session) {
      session.stream?.getTracks().forEach(track => track.stop())
      session.stream = null
    }
    function stop() {
      const session = capture
      if (!session) return
      clearTimeout(session.timer)
      button('stop').disabled = true
      if (!session.recorder) {
        capture = null
        controls()
        status('Microphone request cancelled.')
        return
      }
      try {
        if (session.recorder.state !== 'inactive') session.recorder.stop()
      } catch { session.fail() }
      finally { stopTracks(session) }
    }
    function hide() {
      if (!document.hidden) return
      stop()
      clearPlayer()
      $('.preview').pause()
    }
    function close() {
      if (closed) return
      closed = true
      document.removeEventListener('visibilitychange', hide)
      window.removeEventListener('pagehide', leave)
      stop()
      capture = null
      discard()
      clearPlayer()
      db?.close()
      dialog.remove()
      active = null
    }
    function leave() { dialog.close(); close() }
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('pagehide', leave)
    dialog.addEventListener('close', close, { once: true })
    button('close').onclick = leave
    dialog.showModal()
    button('close').focus()

    const describe = row => [row.prompt || 'Practice', row.skill, new Date(row.created).toLocaleString()].filter(Boolean).join(' · ')
    async function listen(group) {
      clearPlayer()
      const token = playback
      try {
        const store = db.transaction('takes').objectStore('takes')
        const takes = await Promise.all(group.map(row => new Promise((resolve, reject) => {
          const request = store.get(row.id)
          request.onsuccess = () => resolve(request.result)
          request.onerror = () => reject(request.error)
        })))
        if (token !== playback || closed || capture) return
        if (takes.some(take => !take?.blob?.size)) throw new Error('Missing audio')
        for (const take of takes) {
          const label = document.createElement('p'), audio = document.createElement('audio')
          label.textContent = describe(take)
          audio.controls = true
          audio.preload = 'metadata'
          audio.setAttribute('aria-label', 'Saved recording for ' + describe(take))
          audio.onerror = () => status('Unable to play this recording on this device.')
          audio.src = URL.createObjectURL(take.blob)
          $('.tracks').append(label, audio)
        }
        $('.players').hidden = false
        $('.players h4').textContent = group.length === 2 ? 'Compare earlier and later takes' : 'Saved recording'
        $('.players h4').focus()
      } catch { clearPlayer(); status('Recording unavailable. Reopen the library to refresh saved takes.') }
    }
    dialog.addEventListener('play', event => {
      for (const audio of dialog.querySelectorAll('audio')) {
        if (capture || audio !== event.target) audio.pause()
      }
    }, true)
    button('clear').onclick = () => { clearPlayer(); $('.library').focus() }
    function render() {
      clearPlayer()
      const used = size(rows), plan = retention(rows, settings, Date.now())
      $('.usage').textContent = rows.length + ' saved · ' + rows.filter(r => r.milestone).length + ' milestones · ' +
        (used / MB).toFixed(2) + ' of ' + settings.maxMB + ' MiB used' + (used >= settings.maxMB * MB ? ' · Limit reached' : '')
      $('progress').max = settings.maxMB * MB
      $('progress').value = Math.min(used, settings.maxMB * MB)
      const warnings = []
      if (plan.risk.length) warnings.push(plan.risk.length + ' expired recording(s) kept for milestone comparisons. Choose Expired comparison sources to review them.')
      if (plan.soon.length) warnings.push(plan.soon.length + ' routine take(s) expire within a week. Choose Expiring within a week to mark milestones before cleanup.')
      $('.risk').hidden = !warnings.length
      $('.risk').textContent = warnings.join(' ')
      const filter = $('.filter').value
      const review = new Set(filter === 'risk' ? plan.risk : plan.soon)
      const visible = rows.filter(r => filter === 'all' || (filter === 'current' && same(r, { prompt, skill })) ||
        (filter === 'milestone' && r.milestone) || ((filter === 'risk' || filter === 'soon') && review.has(r)))
      const list = $('.list')
      list.replaceChildren()
      if (!visible.length) {
        const empty = document.createElement('li')
        empty.textContent = rows.length ? 'No recordings match this filter.' : 'No recordings saved.'
        list.append(empty)
      }
      for (const row of visible.slice(0, pageSize)) {
        const li = document.createElement('li'), label = document.createElement('p'), actions = document.createElement('div')
        const links = plan.links.get(row.id) || []
        const reference = rows.find(r => r.id === row.reference)
        const expires = new Date(row.created + settings.days * DAY).toLocaleDateString()
        label.textContent = describe(row) + (row.rating ? ' · Self-rating ' + row.rating + '/3' : '') +
          (row.milestone ? ' · Milestone' : links.length ? ' · Kept for ' + links.length + ' milestone comparison(s)' : ' · Expires ' + expires) +
          (reference ? ' · Compared with ' + new Date(reference.created).toLocaleString() : '')
        actions.className = 'row'
        const action = (text, fn) => {
          const el = document.createElement('button')
          el.textContent = text
          el.setAttribute('aria-label', text + ' for ' + describe(row))
          el.onclick = fn
          actions.append(el)
        }
        action('Listen', () => listen([row]))
        if (filter === 'risk') {
          for (const dependent of links)
            action('Compare with milestone from ' + new Date(dependent.created).toLocaleString(), () => listen([row, dependent]))
        }
        const prior = comparison(rows, row, $('.preset').value)
        if (prior) action('Compare', () => listen([prior, row]))
        else {
          const note = document.createElement('small')
          note.textContent = 'No matching earlier take.'
          actions.append(note)
        }
        action(row.milestone ? 'Unmark milestone' : 'Mark milestone', () => modify(row, 'toggle'))
        if (row.milestone && prior && prior.id !== row.reference)
          action('Keep comparison', () => modify(row, 'link', prior))
        if (reference) action('Remove comparison', () => modify(row, 'unlink'))
        action('Delete take', () => modify(row, 'delete'))
        li.append(label, actions)
        list.append(li)
      }
      button('more').hidden = visible.length <= pageSize
      controls()
    }
    $('.filter').onchange = () => { pageSize = 12; render() }
    $('.preset').onchange = render
    button('more').onclick = () => {
      const first = pageSize
      pageSize += 12
      render()
      $('.list').children[first]?.querySelector('button').focus()
    }
    function fillSettings() {
      $('.days').value = settings.days
      $('.max').value = settings.maxMB
      $('.rule').value = settings.rule
    }
    async function commit(work, failure) {
      if (!db || busy || capture) return
      busy = true
      controls()
      try {
        const state = await update(db, work)
        if (closed) return
        rows = state.rows.sort(newest)
        settings = state.settings
        render()
        status(state.message)
        return true
      } catch { status(failure) }
      finally { busy = false; controls() }
    }
    async function modify(entry, action, prior) {
      const done = await commit(tx => {
        const row = tx.rows.find(r => r.id === entry.id)
        if (!row || row.milestone !== entry.milestone || row.reference !== entry.reference)
          return 'Recording changed in another window. Review the library and try again.'
        const dependents = tx.rows.filter(r => r.reference === row.id)
        if (action === 'delete') {
          const warning = dependents.length ? ' This also removes the saved comparison from ' + dependents.length + ' milestone(s).' : ''
          if (!confirm('Permanently delete ' + describe(row) + '?' + warning)) return 'Deletion cancelled.'
          dependents.forEach(r => tx.change(r, { reference: null }))
          tx.remove(row)
          tx.rows = tx.rows.filter(r => r !== row)
        } else if (action === 'link') {
          if (!tx.rows.some(r => r.id === prior.id && same(r, row) && newest(r, row) > 0)) return 'Earlier take unavailable.'
          if (!confirm('Keep ' + describe(prior) + ' past routine expiration for this milestone? Replacing a link releases the previous source for routine cleanup.')) return 'Comparison unchanged.'
          tx.change(row, { reference: prior.id })
        } else if (action === 'unlink') {
          if (!confirm('Remove this comparison? An expired source will be deleted at the next cleanup unless another milestone needs it.')) return 'Comparison kept.'
          tx.change(row, { reference: null })
        } else {
          if (row.milestone && !confirm('Return this milestone to routine retention and release its comparison? Expired takes may be deleted at the next cleanup.')) return 'Milestone kept.'
          tx.change(row, { milestone: !row.milestone, reference: null })
        }
        return action === 'delete' ? 'Recording deleted.' : 'Milestone updated.'
      }, 'Could not update this recording.')
      if (done) $('.library').focus()
    }
    button('settings').onclick = async () => {
      const next = { days: Number($('.days').value), maxMB: Number($('.max').value), rule: $('.rule').value }
      const invalid = ['.days', '.max'].find(s => !$(s).value || !$(s).validity.valid)
      if (invalid || !rules.includes(next.rule)) {
        $(invalid || '.rule').focus()
        status('Enter whole days (1–3650) and MiB (1–1000).')
        return
      }
      await commit(tx => {
        const now = Date.now(), plan = retention(tx.rows, next, now)
        if ((plan.remove.length || plan.risk.length) &&
            !confirm('Delete ' + plan.remove.length + ' expired routine take(s) permanently? ' +
              plan.risk.length + ' expired source(s) will stay for saved milestone comparisons.')) return 'Settings unchanged.'
        tx.preferences.put({ ...tx.settings, ...next }, 'preferences')
        Object.assign(tx.settings, next)
        tx.rows = cleanup(tx, now)
        return 'Retention settings saved. Expired takes deleted: ' + plan.remove.length + '.'
      }, 'Could not apply retention settings.')
    }
    button('model').onclick = async () => {
      $('.preview').pause()
      clearPlayer()
      try { await options.play() } catch { status('The model audio could not be played.') }
    }
    button('record').onclick = async () => {
      if (capture || busy) return
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
        status('Recording unavailable. Use a microphone-enabled app or a secure browser page.')
        return
      }
      if (blob && !confirm('Replace your unsaved preview with a new recording?')) return
      const session = {}
      capture = session
      clearPlayer()
      $('.preview').pause()
      controls()
      status('Waiting for microphone access. Choose Cancel microphone request to withdraw.')
      session.fail = error => {
        stopTracks(session)
        clearTimeout(session.timer)
        if (capture !== session || closed) return
        capture = null
        button('stop').disabled = true
        controls()
        status(microphoneError(error))
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
        session.stream = stream
        if (capture !== session || closed || !dialog.open || document.hidden) {
          stopTracks(session)
          if (capture === session) stop()
          return
        }
        // Use the device's supported encoder and the MIME type it actually emits.
        const recorder = session.recorder = new MediaRecorder(stream)
        const chunks = []
        recorder.ondataavailable = event => {
          if (capture === session && event.data?.size) chunks.push(event.data)
        }
        recorder.onerror = event => session.fail(event.error)
        recorder.onstop = () => {
          stopTracks(session)
          clearTimeout(session.timer)
          if (capture !== session || closed || !dialog.open) return
          capture = null
          button('stop').disabled = true
          controls()
          if (!chunks.length) { status('The recording is empty. Try recording again.'); return }
          blob = new Blob(chunks, { type: recorder.mimeType || chunks[0].type })
          $('.preview').src = URL.createObjectURL(blob)
          $('.preview').hidden = false
          controls()
          status(db ? 'Recording ready. Listen before saving.' : 'Recording ready for preview. Local storage unavailable.')
        }
        recorder.start()
        discard()
        button('stop').disabled = false
        button('stop').focus()
        session.timer = setTimeout(stop, 120000)
        status('Recording. Choose Stop recording when finished.')
      } catch (error) { session.fail(error) }
    }
    button('cancel').onclick = stop
    button('stop').onclick = stop
    button('discard').onclick = () => { discard(); status('Preview discarded.') }
    const result = () => ({ prompt, skill, rating: $('.rating').value ? Number($('.rating').value) : null, milestone: $('.milestone').checked })
    function report(value, message) {
      try { options.onPractice?.(value); status(message) }
      catch { status(message + ' Study history could not be updated.') }
    }
    button('practice').onclick = () => {
      const value = result()
      discard()
      report(value, 'Practice noted without saving audio.')
    }
    button('save').onclick = async () => {
      if (!blob) return
      const value = result(), take = { ...value, blob, created: Date.now() }
      let saved = false
      const done = await commit(tx => {
        const why = reason(tx.rows, tx.settings, take)
        if (why) return why
        tx.add(take)
        saved = true
        return 'Recording saved locally.'
      }, 'Could not save. Browser storage may be full or unavailable.')
      if (done && saved) {
        discard()
        report(value, 'Recording saved locally.')
      }
    }
    controls()
    try {
      db = await openDB()
      if (closed) { db.close(); return }
      db.onversionchange = () => { db.close(); db = null; controls(); status('Storage upgraded. Reopen the library.') }
      const loaded = await commit(tx => {
        const count = tx.rows.length
        tx.rows = cleanup(tx, Date.now())
        return count > tx.rows.length ? (count - tx.rows.length) + ' expired routine recording(s) deleted.' : ''
      }, 'Local voice storage is unavailable.')
      if (loaded) fillSettings()
      else { db?.close(); db = null }
    } catch { db = null }
    if (!db && !closed) {
      status('Local voice storage unavailable. Close other app windows and try again. You can still record and listen privately.')
      $('.usage').textContent = 'Recording library unavailable.'
      controls()
    }
  }
  window.Voice = { open, _test: { settingsFor, expired, size, reason, defaults, DAY, MB, comparison, retention, metadata, microphoneError } }
})()

