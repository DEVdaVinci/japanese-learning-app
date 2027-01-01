// Offline transfer for jla-study v1. Keep recovery records outside the learner profile.
;(() => {
  'use strict'

  const limit = 32 * 1024 * 1024
  const methods = ['Adaptive', 'Short', 'Full']
  const modes = ['en', 'kana', 'roma', 'ink', 'sayJa', 'sayEn']
  const cues = ['text', 'audio', 'both', 'copy', 'blank']
  const kinds = ['initial', 'corrective', 'confirmation', 'model', 'reveal', 'repair',
    'feedback', 'listening', 'rebuild', 'choice', 'meaning', 'spelling', 'retry', 'review']
  const stale = 'Study data changed. Reload the app and review a fresh preview.'
  const invalid = 'This backup contains invalid study data. Choose a different copy.'
  const tooLarge = 'Backups must be 32 MiB or smaller.'
  const encode = JSON.stringify
  const string = x => typeof x === 'string'
  const text = x => string(x) && !!x.trim()
  const object = x => !!x && typeof x === 'object' && !Array.isArray(x)
  const array = (x, test, min = 0) => Array.isArray(x) && x.length >= min && x.every(test)
  const integer = (x, min = 0, max = Number.MAX_SAFE_INTEGER) =>
    Number.isSafeInteger(x) && x >= min && x <= max
  const time = x => integer(x, 0, 8640000000000000)
  const duration = x => Number.isFinite(x) && x >= 0
  const index = values => x => integer(x, 0, values.length - 1)
  const word = x => array(x, text, 2)
  const words = x => array(x, word, 1)
  const key = w => encode(w.slice(0, 2).map(x => x.trim().normalize('NFC').toLowerCase().replaceAll('’', "'")))
  const date = x => /^\d{4}-\d\d-\d\d$/.test(x) && Number.isFinite(Date.parse(x)) &&
    new Date(x).toISOString().slice(0, 10) === x
  const safeLabel = x => text(x) && !/[<>&"']/.test(x)
  const audio = p => object(p) && ['ja', 'en'].includes(p.lang) && time(p.at)
  const step = t => object(t) && modes.includes(t.mode) && cues.includes(t.cue) && integer(t.count, 1, 99)
  const prefs = p => object(p) && array(p.first, step, 1) && array(p.fix, step, 1) &&
    integer(p.goal, 1, 30) && integer(p.budget, 1, 240) &&
    ['auto', 'guided', 'speak', 'boundary'].every(k => typeof p[k] === 'boolean')

  class RecoveryError extends Error {}
  function check(ok, message = invalid) {
    if (!ok) throw new RecoveryError(message)
  }

  // Check even files with a valid checksum. Some fields become labels, HTML attributes
  // or array indices when the main app renders a report or resumes a paused session.
  function inspect(value, depth = 0) {
    check(depth < 32)
    if (typeof value === 'number') check(Number.isFinite(value))
    if (value && typeof value === 'object') {
      for (const k of Object.keys(value)) {
        check(!['__proto__', 'constructor', 'prototype'].includes(k))
        inspect(value[k], depth + 1)
      }
    }
  }
  function transcripts(x) {
    return (x.guesses == null || array(x.guesses, g => object(g) && string(g.text) &&
      (g.score == null || Number.isFinite(g.score)))) &&
      (x.matchedChoices == null || (x.guesses && array(x.matchedChoices, index(x.guesses))))
  }
  function event(e) {
    return object(e) && kinds.includes(e.kind) && word(e.word) && key(e.word) === e.key &&
      time(e.at) && duration(e.ms) && methods.includes(e.method) &&
      (e.session == null || time(e.session)) && (e.startedAt == null || time(e.startedAt)) &&
      (e.plays == null || array(e.plays, audio)) && transcripts(e) &&
      (e.position == null || integer(e.position, 1) && integer(e.size, e.position)) &&
      (e.range == null || integer(e.range, 1) || safeLabel(e.range)) &&
      (e.effort == null || ['', 'Hard', 'Okay', 'Easy', 'Forgot'].includes(e.effort)) &&
      (e.ok == null || typeof e.ok === 'boolean') &&
      (e.answer == null || string(e.answer)) && (e.confusedWith == null || string(e.confusedWith)) &&
      (e.mode == null || modes.includes(e.mode)) && (e.requested == null || modes.includes(e.requested)) &&
      (e.cue == null || cues.includes(e.cue))
  }
  function session(s, count) {
    return object(s) && time(s.id) && text(s.name) && integer(count, 1) &&
      [...methods, 'Review'].includes(s.method) && (s.prefs == null || prefs(s.prefs)) &&
      array(s.summary, row => object(row) && safeLabel(row.title) && integer(row.n, 1) &&
        integer(row.right, 0, row.n)) &&
      ((!s.tracked && !s.breaks) || array(s.breaks, b => object(b) && time(b.start) &&
        time(b.end) && safeLabel(b.reason))) &&
      (!s.trial || (s.prefs && s.trial.version === 1 && array(s.trial.items, item => object(item) &&
        word(item.word) && key(item.word) === item.key && typeof item.extra === 'boolean', 2) &&
        s.trial.items.length === count)) &&
      (s.keys == null || array(s.keys, text))
  }
  function run(s) {
    if (!object(s) || !words(s.words) || !session(s, s.words.length)) return false
    const id = index(s.words)
    const queue = q => array(q, id, 1)
    if (!queue(s.queue) || !integer(s.pos, 0, s.queue.length) ||
        !array(s.methods, m => methods.includes(m)) || s.methods.length !== s.words.length ||
        !array(s.repeated, v => typeof v === 'boolean') || s.repeated.length !== s.words.length ||
        (s.effort != null && !['', 'Okay', 'Hard', 'Easy'].includes(s.effort)) ||
        (s.round && !['meaning', 'choice', 'spelling', 'review', 'rebuild'].includes(s.round)) ||
        !array(s.plan, p => object(p) && queue(p.items) && (!p.learn || queue(p.learn))) ||
        !integer(s.step, 0, s.plan.length) || !integer(s.attempt) ||
        !array(s.results, r => object(r) && id(r.id)) || !array(s.missing, id) ||
        (s.plays != null && !array(s.plays, audio)) || (s.reason != null && !safeLabel(s.reason)) ||
        !duration(s.elapsed) || !duration(s.total)) return false
    if (s.page === 'feedback') return s.round && s.summary.length && s.results.length
    if (!index(s.queue)(s.pos)) return false
    if (s.page === 'rebuild') return s.step < s.plan.length &&
      array(s.rows, row => array(row, string, 2)) && s.rows.length === s.queue.length
    if (s.page === 'learn') return s.step < s.plan.length
    if (s.page === 'prompt' || s.page === 'correction') {
      return ['meaning', 'choice', 'spelling', 'review'].includes(s.round) &&
        array(s.choices, id) && string(s.input) && (s.page === 'prompt' || s.results.length)
    }
    const d = s.practice
    return s.page === 'practice' && object(d) && id(d.i) && array(d.steps, step, 1) &&
      index(d.steps)(d.index) && integer(d.rep, 0, d.steps[d.index].count - 1) && integer(d.tries) &&
      (d.fromPrompt || s.step < s.plan.length) && (d.answer == null || string(d.answer)) && transcripts(d) &&
      (!d.result || (modes.includes(d.result.mode) && transcripts(d.result))) &&
      (!d.strokes || array(d.strokes, path => array(path, p => array(p, Number.isFinite, 2) && p.length === 2, 1)))
  }
  const answerModes = ['system', 'board', 'roman', 'avoid']
  const courseEvent = e => object(e) && text(e.key) && text(e.skill) && time(e.at)
  const question = q => object(q) && text(q.key) && text(q.unit) && text(q.skill) &&
    text(q.prompt) && array(q.answers, text, 1) && (q.choices == null || array(q.choices, text, 1))

  function courseSession(session) {
    if (session == null) return true
    if (!object(session) || session.version !== 1 || !text(session.kind) ||
        !array(session.queue, question, 1) || !index(session.queue)(session.pos) ||
        !string(session.draft) || !duration(session.elapsed) || !time(session.active) ||
        !time(session.started) || !time(session.at) || !answerModes.includes(session.mode) ||
        !array(session.results, courseEvent)) return false

    const current = session.queue[session.pos]
    // Recognition uses a generated answer bank for kana spelling.
    if (session.alternatives != null && !array(session.alternatives, text, 1)) return false
    if (session.mode === 'avoid' && current.skill === 'kana spelling' &&
        !current.choices && !session.alternatives) return false

    // A save can interrupt either the draft or the feedback before Continue.
    if (session.grade == null) return session.results.length === session.pos
    return session.results.length === session.pos + 1 &&
      encode(session.grade) === encode(session.results[session.pos])
  }
  function course(c) {
    if (!object(c) || !object(c.settings)) return false
    const p = c.settings
    return array(c.events, courseEvent) &&
      array(c.completed, text) && array(c.overrides, text) && object(c.ratings) &&
      (p.script == null || answerModes.includes(p.script)) &&
      integer(p.threshold, 50, 100) && integer(p.interval, 1, 365) &&
      integer(p.maxDays, 1, 730) && integer(p.retries, 0, 5) &&
      courseSession(c.session) && courseSession(c.assessment)
  }
  function validate(local, practice) {
    inspect(local)
    inspect(practice)
    check(object(local) && integer(local.revision) && methods.includes(local.method) &&
      array(local.lists, l => object(l) && text(l.name) && words(l.words) && (l.id == null || text(l.id)), 1) &&
      index(local.lists)(local.selected) && integer(local.count, 1, local.lists[local.selected].words.length) &&
      prefs(local.prefs) && object(local.plans) && Object.entries(local.plans).every(([d, w]) => date(d) && words(w)) &&
      array(local.previews, p => audio(p) && text(p.key)) &&
      array(local.sessions, s => object(s) && session(s, s.count) && time(s.at) && duration(s.ms)) &&
      (local.course == null || course(local.course)) && (local.run === null || run(local.run)) && array(practice, event))
  }

  function bytes(value) {
    check(string(value) && value.length <= limit, tooLarge)
    const result = new TextEncoder().encode(value)
    check(result.length <= limit, tooLarge)
    return result
  }
  async function digest(value) {
    check(window.crypto?.subtle, 'Open the app in a secure context to verify backups.')
    const hash = await window.crypto.subtle.digest('SHA-256', bytes(encode(value)))
    return Array.from(new Uint8Array(hash), x => x.toString(16).padStart(2, '0')).join('')
  }
  async function backup(local, practice) {
    validate(local, practice)
    const body = {format: 'jla-study', version: 1, createdAt: Date.now(), local, practice}
    const file = encode({...body, sha256: await digest(body)})
    bytes(file)
    return file
  }
  async function parse(file) {
    bytes(file)
    let body
    try { body = JSON.parse(file) }
    catch { throw new RecoveryError('Incomplete or unreadable JSON. Choose a complete backup.') }
    check(object(body) && body.format === 'jla-study' && body.version === 1,
      'Choose a Japanese Learning App v1 profile backup.')
    const {sha256, ...payload} = body
    check(time(body.createdAt) && Object.keys(payload).length === 5 && string(sha256))
    inspect(payload)
    check(sha256 === await digest(payload), 'Checksum mismatch. The backup may be incomplete or damaged.')
    validate(body.local, body.practice)
    return body
  }

  const pendingKey = 'recovery.pending'
  const previousKey = 'recovery.previous'
  const savedKey = 'recovery.saved'
  const lastKey = 'recovery.last'

  // All reads belong to the same snapshot. A writer rechecks both stores under
  // the write lock. Do no asynchronous hashing or file work inside the transaction.
  function access(db, mode, visit) {
    return new Promise((resolve, reject) => {
      check(db.name === 'jla-study' && db.version === 1, 'Open a v1 study profile first.')
      const tx = db.transaction(['state', 'practice'], mode, {durability: 'strict'})
      const state = tx.objectStore('state')
      const practice = tx.objectStore('practice')
      let result, failure
      tx.oncomplete = () => resolve(result)
      tx.onabort = () => reject(failure || tx.error || new RecoveryError('Transfer interrupted. Try again.'))
      const local = state.get('local')
      const pending = state.get(pendingKey)
      const previous = state.get(previousKey)
      const saved = state.get(savedKey)
      const last = state.get(lastKey)
      const events = practice.getAll()
      events.onsuccess = () => {
        try {
          result = visit({local: local.result, practice: events.result, pending: pending.result,
            previous: previous.result, saved: saved.result, last: last.result}, state, practice)
        } catch (error) {
          failure = error
          tx.abort()
        }
      }
    })
  }

  // Opening course tools initializes a profile before the first app save.
  // Give it a stable rollback target without advancing the app's revision.
  async function snapshot(db, data, log) {
    const stored = await access(db, 'readwrite', (current, state) => {
      check(data.revision === (current.local?.revision ?? 0) && encode(log) === encode(current.practice), stale)
      if (current.local === undefined && data.course) {
        current.local = structuredClone(data)
        state.add(current.local, 'local')
      }
      return current
    })
    const local = structuredClone(stored.local ?? data)
    for (const k of ['plans', 'prefs', 'previews']) local[k] ??= structuredClone(data[k])
    const base = await digest({local, practice: stored.practice})
    return {stored, local, base}
  }
  function change(db, source, edit) {
    const before = source.stored
    return access(db, 'readwrite', (current, state, practice) => {
      check(encode(current.local) === encode(before.local) &&
        encode(current.practice) === encode(before.practice), stale)
      check(encode(current.pending) === encode(before.pending) &&
        current.previous === before.previous && current.saved === before.saved,
        'Another tab changed a backup or preview. Close and reopen recovery.')
      edit(state, practice)
    })
  }

  // Ignore the export date and the per-device revision for duplicate detection.
  const content = (local, practice) => ({local: {...local, revision: 0}, practice})
  async function preview(source, file) {
    const input = await parse(file)
    // Research participation is a device choice. Import measurements as
    // history without enabling further collection via a restored setting.
    if (input.local.research && typeof input.local.research === 'object') {
      input.local.research.enabled = source.local.research?.enabled === true && input.local.research.enabled === true
    }
    const profile = content(input.local, input.practice)
    const same = encode(profile) === encode(content(source.local, source.stored.practice))
    const id = await digest(profile)
    return {input, same, id, replay: source.stored.last?.id === id}
  }

  async function restore(db, source) {
    const pending = source.stored.pending
    check(pending && pending.base === source.base, stale)
    const {input, same, id} = await preview(source, pending.file)
    check(!same, 'This profile already matches the backup.')
    const previous = await backup(source.local, source.stored.practice)
    // Only the destination owns its revision. Old tabs must fail the app's next save.
    const revision = source.local.revision + 1
    check(integer(revision), 'This profile cannot advance its revision.')
    await change(db, source, (state, practice) => {
      practice.clear()
      for (const e of input.practice) practice.add(e)
      state.put({...input.local, revision}, 'local')
      state.put(previous, previousKey)
      state.put({id, revision, at: Date.now()}, lastKey)
      state.delete(pendingKey)
    })
  }

  function open(db, data, log) {
    if (document.getElementById('jla-recovery')) return
    const dialog = document.createElement('dialog')
    dialog.id = 'jla-recovery'
    dialog.setAttribute('aria-labelledby', 'jla-recovery-title')
    dialog.innerHTML = `
      <style>
        #jla-recovery{padding:0;background:var(--paper);color:var(--ink);border:none;border-radius:18px;
          width:min(580px,95vw);max-height:92vh;overscroll-behavior:contain}
        #jla-recovery::backdrop{background:#102e2dcc}
        #jla-recovery .rc-head{position:sticky;top:0;padding:12px 5%;background:var(--pale);z-index:1}
        #jla-recovery h2{margin:0;font-size:clamp(21px,5vw,27px)}
        #jla-recovery h3{font:24px Georgia,serif;margin:0 0 6px}
        #jla-recovery .rc-body{padding:18px 5%}
        #jla-recovery .actions{margin:12px 0}
        #jla-recovery .rc-status:empty{display:none}
        #jla-recovery .rc-status{margin:0 0 14px}
        #jla-recovery table{width:100%;table-layout:fixed}
        #jla-recovery th,#jla-recovery td{white-space:normal;min-width:0;padding:8px 3px}
        #jla-recovery tr>*:first-child{width:40%}
        #jla-recovery a{display:inline-block;border-radius:9px}
        #jla-recovery input[type=file]{display:block;width:100%;font-size:14px;margin:8px 0 18px}
        #jla-recovery input::file-selector-button{min-height:44px;font:inherit}
        #jla-recovery button:disabled{opacity:.5;cursor:default}
        #jla-recovery input[type=checkbox]{width:20px;height:20px;flex:none;accent-color:var(--ink)}
        #jla-recovery summary{cursor:pointer;padding:10px 0}
      </style>
      <div class="line rc-head"><h2 id="jla-recovery-title">Backup &amp; restore</h2>
        <button type="button" data-do="close" autofocus>Close</button></div>
      <div class="rc-body">
        <p role="alert" tabindex="-1" class="rc-status bad"></p>
        <p role="status" class="rc-status good"></p>
        <div class="rc-panel"></div>
      </div>`
    const find = selector => dialog.querySelector(selector)
    const panel = find('.rc-panel')
    const alert = find('[role=alert]')
    const status = find('[role=status]')
    const close = find('[data-do=close]')
    let source, busy = false, committed = false, fileURL
    const when = ms => new Date(ms).toLocaleString()
    const button = (action, label, style = 'secondary') =>
      `<button type="button" class="${style}" data-do="${action}">${label}</button>`
    function clearFile() {
      if (fileURL) URL.revokeObjectURL(fileURL)
      fileURL = null
    }
    function show(html, focus = true) {
      clearFile()
      panel.innerHTML = html
      dialog.scrollTop = 0
      if (focus) {
        const title = find('h3')
        title.tabIndex = -1
        title.focus({preventScroll: true})
      }
    }

    async function perform(action) {
      if (busy) return
      busy = true
      close.disabled = true
      alert.textContent = ''
      status.textContent = 'Checking local data…'
      panel.setAttribute('aria-busy', 'true')
      try {
        status.textContent = await action() || ''
        if (status.textContent) dialog.scrollTop = 0
      } catch (error) {
        status.textContent = ''
        alert.textContent = error instanceof RecoveryError ? error.message :
          error?.name === 'QuotaExceededError' ? 'Storage full. Free space and try again.' :
            'Could not complete the transfer. Check the file and available device storage.'
        alert.focus()
      } finally {
        busy = false
        close.disabled = false
        panel.removeAttribute('aria-busy')
        if (dialog.open && !dialog.contains(document.activeElement)) close.focus({preventScroll:true})
      }
    }

    function home(focus = true) {
      const {stored, local} = source
      show(`<div class="kicker">On this device</div>
        <h3>${local.sessions.length} sessions · ${stored.practice.length} contacts</h3>
        <p>${local.lists.length} lists · ${Object.keys(local.plans).length} planned days ·
          ${local.course?.events.length || 0} course attempts ·
          ${local.run || local.course?.session ? 'Lesson in progress' : 'No paused lesson'}
          ${local.course?.assessment ? '· Paused skill check' : ''}</p>
        ${stored.last ? `<small>Last restore · ${when(stored.last.at)}</small>` : ''}
        <section class="card"><h3>Back up this profile</h3>
          <p>This unencrypted file can include identifiers, notes, lists, settings, plans, progress, answers, transcripts, timing history and unfinished lessons. Store it privately.
          Voice recordings stay on this device.</p>
          <div class="actions">${button('export', 'Export backup', 'primary')}
            ${button('save', stored.saved ? 'Update device backup' : 'Save device backup')}</div>
          <small>Clearing app data also removes backups kept on this device.</small>
        </section>
        <h3>Restore a profile</h3>
        <p>Review a trusted backup before replacing anything. Up to 32 MiB.</p>
        <div class="actions">
          ${stored.saved ? button('saved', 'Preview device backup') : ''}
          ${stored.previous ? button('previous', 'Preview before last restore') : ''}
        </div>
        <label>Preview a backup file<input type="file" accept=".json,application/json"></label>
        <details><summary>Paste backup text instead</summary>
          <label>Backup JSON<textarea rows="4" spellcheck="false" autocapitalize="off" autocomplete="off"></textarea></label>
          <div class="actions">${button('paste', 'Preview pasted backup')}</div>
        </details>`, focus)
    }

    async function exportFile() {
      const file = await backup(source.local, source.stored.practice)
      show(`<h3>Keep your copy private</h3>
        <p>This file contains your study history in plain text. Save it somewhere you trust.</p>
        <div class="actions"><a class="primary">Download JSON</a></div>
        <p>If downloads are unavailable, select and copy the complete text to a private file.
        Paste it into Restore on the other device.</p>
        <label>Backup JSON<textarea readonly rows="4" spellcheck="false"></textarea></label>
        <div class="actions">${button('select', 'Select all text')}${button('home', 'Back')}</div>`)
      fileURL = URL.createObjectURL(new Blob([file], {type: 'application/json'}))
      const link = find('a')
      link.href = fileURL
      link.download = 'jla-study-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json'
      find('textarea').value = file
    }

    function compare({input, replay}) {
      const metrics = (local, practice) => [local.lists.length, Object.keys(local.plans).length,
        local.sessions.length, practice.length, practice.length ? when(practice.at(-1).at) : '—',
        local.course?.events.length || 0, local.run || local.course?.session ? 'Yes' : 'No',
        local.course?.assessment ? 'Yes' : 'No']
      const before = metrics(source.local, source.stored.practice)
      const after = metrics(input.local, input.practice)
      const rows = ['Lists', 'Planned days', 'Sessions', 'Practice contacts', 'Last contact',
        'Course attempts', 'Paused lesson', 'Paused skill check']
      show(`<div class="kicker">Restore preview</div><h3>Compare profiles</h3>
        <p>Backup created ${when(input.createdAt)} · Checksum verified</p>
        <table aria-label="Profile comparison"><thead><tr><th scope="col">Study data</th>
          <th scope="col">This device</th><th scope="col">Backup</th></tr></thead><tbody>
        ${rows.map((name, i) => `<tr><th scope="row">${name}</th><td>${before[i]}</td><td>${after[i]}</td></tr>`).join('')}
        </tbody></table>
        <p class="note bad">${replay ? 'You already restored this backup. Later changes will be lost. ' : ''}
          Research logging stays off unless both profiles have opted in.
          This replaces all local progress, settings and lists, including any paused lesson.
          Profiles cannot be merged.</p>
        <p>We’ll keep one copy of the profile you replace, overwriting the previous rollback copy.
          Closing now saves this preview for later.</p>
        <label class="choice"><input type="checkbox">Replace my current profile with this backup</label>
        <div class="actions"><button type="button" class="primary" data-do="restore" disabled>Restore and reload</button>
          ${button('discard', 'Discard preview')}</div>`)
    }

    async function stage(file) {
      const result = await preview(source, file)
      if (result.same) return 'This backup already matches the profile on this device. Nothing changed.'
      const pending = {file, base: source.base}
      await change(db, source, state => state.put(pending, pendingKey))
      source.stored.pending = pending
      compare(result)
    }

    async function load() {
      source = await snapshot(db, data, log)
      const {pending} = source.stored
      if (pending === undefined) return home(false)
      show(`<h3>Unfinished restore</h3><p>Your current profile is still in place.</p>
        <div class="actions">${button('discard', 'Discard preview')}</div>`)
      check(pending && pending.base === source.base,
        'Your profile changed after this preview. Discard it and preview the backup again.')
      const result = await preview(source, pending.file)
      check(!result.same, 'This backup already matches your profile. Discard the preview.')
      compare(result)
      return 'Resumed an unfinished preview. No changes applied.'
    }

    const actions = {
      home, export: exportFile,
      paste: () => stage(find('textarea').value.trim()),
      saved: () => stage(source.stored.saved),
      previous: () => stage(source.stored.previous),
      save: async () => {
        if (source.stored.saved && !window.confirm('Replace the existing device backup?')) return
        const file = await backup(source.local, source.stored.practice)
        await change(db, source, state => state.put(file, savedKey))
        source.stored.saved = file
        home()
        return 'Device backup saved.'
      },
      discard: async () => {
        await change(db, source, state => state.delete(pendingKey))
        source.stored.pending = undefined
        home()
        return 'Preview discarded. Your profile is unchanged.'
      },
      restore: async () => {
        check(find('input[type=checkbox]').checked, 'Confirm replacement first.')
        check(data.revision === source.local.revision, stale)
        await restore(db, source)
        committed = true
        close.textContent = 'Reload'
        show('<h3>Profile restored</h3><p>Reload to use the restored profile.</p>')
        window.location.reload()
      }
    }
    dialog.addEventListener('click', e => {
      const action = e.target.closest('button')?.dataset.do
      if (!action || busy) return
      if (action === 'close') return committed ? window.location.reload() : dialog.close()
      if (action === 'select') {
        find('textarea').focus()
        find('textarea').select()
        return
      }
      perform(actions[action])
    })
    dialog.addEventListener('change', e => {
      if (e.target.type === 'checkbox') find('[data-do=restore]').disabled = !e.target.checked
      if (e.target.type !== 'file' || busy) return
      const file = e.target.files[0]
      e.target.value = ''
      if (file) perform(async () => {
        check(file.size <= limit, tooLarge)
        const decoder = new TextDecoder('utf-8', {fatal: true})
        return stage(decoder.decode(await file.arrayBuffer()))
      })
    })
    dialog.addEventListener('cancel', e => {
      if (busy || committed) e.preventDefault()
    })
    dialog.addEventListener('close', () => {
      clearFile()
      dialog.remove()
    }, {once: true})
    document.body.append(dialog)
    dialog.showModal()
    return perform(load)
  }

  window.Recovery = Object.freeze({open})
})()
