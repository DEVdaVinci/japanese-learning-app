// Listening lab for the bundled Japanese recordings.
;(() => {
  'use strict'
  const day = 86400000
  const skills = { meaning: 'Choose the meaning', kana: 'Type the kana' }
  const modes = { practice: 'Practice', assessment: 'Assessment' }
  const priorities = { mixed: 'Adaptive mix', due: 'Due for a delayed check', misses: 'Last answer missed', fresh: 'No score yet', new: 'New to the lab' }
  const steps = [{ rate: 0.75, plays: 3 }, { rate: 0.9, plays: 2 }, { rate: 1, plays: 1 }]
  const paces = { auto: 'Adapt to my answers', 0: 'Slow · 3 plays at 0.75×', 1: 'Steady · 2 plays at 0.9×', 2: 'Natural · 1 play at 1×' }
  const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
  const kana = value => value.normalize('NFKC').trim().replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 96))

  function catalog(chapters, readings) {
    const clips = new Map()
    for (const chapter of chapters) {
      for (const group of chapter.groups) {
        for (const word of group.words) {
          const id = readings.get(word[0])
          if (/^ja\d{3}$/.test(id) && !clips.has(id)) clips.set(id, { id, word })
        }
      }
    }
    return [...clips.values()]
  }

  // Lists select recordings. Always grade against the bundled vocabulary.
  function sources(clips, lists) {
    const result = [{ name: 'All recordings', items: clips }]
    for (const list of lists) {
      const readings = new Set(list.words.map(word => word[0]))
      const items = clips.filter(item => readings.has(item.word[0]))
      if (items.length) result.push({ name: list.name, items })
    }
    return result
  }

  function shuffle(items) {
    const copy = items.slice()
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[copy[i], copy[j]] = [copy[j], copy[i]]
    }
    return copy
  }

  function choices(target, clips) {
    const used = new Set(target.word.slice(1))
    const options = [target.word[1]]
    for (const { word } of shuffle(clips)) {
      if (word.slice(1).some(value => used.has(value))) continue
      options.push(word[1])
      word.slice(1).forEach(value => used.add(value))
      if (options.length === 4) break
    }
    return shuffle(options)
  }

  function history(events, skill) {
    const latest = new Map()
    for (const event of events) {
      if (event.skill === skill) latest.set(event.id, event)
    }
    return latest
  }

  // An interrupted prompt or work on the other skill restarts the lab's delay.
  function dueAt(previous, contact) {
    return previous ? Math.max(previous.at, contact || 0) + day : null
  }

  function queue(items, latest, contacts, priority, now) {
    const ranked = []
    for (const item of shuffle(items)) {
      const previous = latest.get(item.id)
      const due = dueAt(previous, contacts[item.id])
      const ready = due !== null && now >= due
      const missed = previous?.ok === false
      if (priority === 'due' && !ready) continue
      if (priority === 'misses' && !missed) continue
      if (priority === 'fresh' && previous) continue
      if (priority === 'new' && (previous || contacts[item.id] != null)) continue
      const rank = ready ? 0 : missed ? 1 : !previous ? 2 : 3
      ranked.push({ item, rank, at: previous?.at || 0 })
    }
    return ranked.sort((a, b) => a.rank - b.rank || a.at - b.at).map(row => row.item)
  }

  function level(previous, mode, pace = 'auto') {
    if (mode === 'assessment') return 2
    if (pace !== 'auto') return Number(pace)
    if (!previous) return 0
    if (!previous.ok) return Math.max(0, previous.level - 1)
    return Math.min(2, previous.level + (previous.extra ? 0 : 1))
  }

  function outcome(round, answer, at) {
    const { item, skill, mode, stage, rates, due, started } = round
    const ok = skill === 'kana' ? kana(answer) === kana(item.word[0]) : answer === item.word[1]
    const assisted = rates.length > 1 || rates.some(rate => rate !== 1)
    return {
      id: item.id, at, skill, mode, ok, level: stage, rates: rates.slice(),
      extra: rates.length > steps[stage].plays || rates.some(rate => rate < steps[stage].rate),
      support: assisted ? 'assisted' : 'single',
      delayed: mode === 'assessment' && due !== null && started >= due
    }
  }

  function summary(events) {
    const rows = new Map()
    for (const e of events) {
      const key = [e.skill, e.mode, e.support].join('/')
      if (!rows.has(key)) rows.set(key, { skill: e.skill, mode: e.mode, support: e.support, n: 0, hits: 0, delayed: 0, retained: 0 })
      const row = rows.get(key)
      row.n++
      if (e.ok) row.hits++
      if (e.delayed) {
        row.delayed++
        if (e.ok) row.retained++
      }
    }
    return [...rows.values()]
  }

  function source(id) {
    if (typeof id !== 'string' || !/^ja\d{3}$/.test(id)) throw Error('Unknown recording')
    if (!window.LessonSpeech) return 'audio/' + id + '.mp3'
    const uri = window.LessonSpeech.clip(id)
    if (typeof uri !== 'string' || !/^data:audio\/mpeg;base64,[A-Za-z0-9+/]+=*$/.test(uri)) throw Error('Missing recording')
    return uri
  }

  // A rejected request is not an exposure. A partial play is a contact, never a score.
  function startPlayback(player, active, heard, unavailable) {
    return player.play().then(() => {
      if (active()) heard()
    }).catch(() => {
      if (active()) unavailable()
    })
  }

  function contact(data, word, at) {
    if (typeof wordKey !== 'function') return
    const key = wordKey(word)
    const prior = typeof historyIndex !== 'undefined' && historyIndex?.lookup(key)
    const assigned = !prior && data.sessions?.find(s => s.trial?.items.some(item => item.key === key))
    if ((prior || assigned) && typeof pending !== 'undefined') {
      pending.push({ at, key, word, kind: 'listening', ms: 0, method: prior?.method ?? assigned.method,
        repeated: true, plays: [{ lang: 'ja', at }] })
    } else {
      ;(data.previews ??= []).push({ at, key, lang: 'ja' })
    }
  }

  let active
  function open({ data, save }) {
    if (active) return active.focus()
    const clips = catalog(genki, nativeReadings)
    const pools = sources(clips, data.lists ?? [])
    const lab = data.ear ??= { events: [], contacts: {} }
    const dialog = document.createElement('dialog')
    dialog.className = 'ear'
    dialog.setAttribute('aria-labelledby', 'ear-title')
    dialog.innerHTML = `<style>
      .ear{width:min(640px,calc(100% - 20px));max-height:92dvh;overflow:auto;padding:clamp(16px,4vw,30px);
        background:var(--paper);color:var(--ink);border:1px solid var(--line);border-radius:18px;overflow-wrap:anywhere}
      .ear::backdrop{background:#102b29a8}
      .ear .panel,.ear form{display:grid;gap:14px}
      .ear .band{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
      .ear .pair{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(200px,100%),1fr));gap:12px}
      .ear label{min-width:0;font-weight:600}
      .ear .sound{padding:18px;background:var(--pale);border-radius:14px;display:grid;gap:12px}
      .ear .sound button{background:#fffefa;border:1px solid #91a9a1}
      .ear .sound .primary{background:var(--ink);color:white}
      .ear select{max-width:100%}
      .ear button:disabled{opacity:.55;cursor:default}
      .ear .choice{margin:0;font-weight:400}
      .ear summary{cursor:pointer;min-height:44px;padding:10px 0;font-weight:600}
      .ear h2#ear-title{margin:0}
      .ear fieldset{display:grid;min-width:0}
      .ear form,.ear .response,.ear .sound{min-width:0}
      .ear h3{font-size:21px;margin:0}
      .ear .answer{font-size:28px}
      .ear .report{padding:10px 0;border-top:1px solid var(--line)}
      .ear .status:empty{display:none}
    </style>
    <div class="band"><h2 id="ear-title">Listening lab</h2><button class="secondary" data-act="close">Close</button></div>
    <hr><div class="panel"></div><p role="alert" class="status"></p>`
    const $ = selector => dialog.querySelector(selector)
    const panel = $('.panel')
    let sourceIndex = 0, mode = 'practice', skill = 'meaning', priority = 'mixed', pace = 'auto'
    let round, audio, failed = false
    const button = (action, title, style = 'secondary') =>
      `<button type="button" class="${style}" data-act="${action}">${title}</button>`
    const field = (id, title, values, selected) =>
      `<label>${title}<select name="${id}">${Object.entries(values).map(([key, value]) =>
        `<option value="${key}" ${String(selected) === key ? 'selected' : ''}>${escape(value)}</option>`).join('')}</select></label>`
    function stop() {
      if (!audio) return
      audio.onended = audio.onerror = null
      audio.pause()
      audio = null
    }
    function persist() {
      function fail() {
        failed = true
        stop()
        panel.textContent = ''
        $('.status').textContent = 'Saving stopped. Close the lab and reload to check your history.'
      }
      try { Promise.resolve(save()).catch(fail) } catch { fail() }
    }
    function setup() {
      stop()
      round = null
      const options = pools.map(pool => pool.name + ' · ' + pool.items.length)
      panel.innerHTML = `<p>Japanese recordings from Tofugu and WaniKani. The speaker’s native language is unverified. Lists filter by reading. Meanings and answer choices come from the built-in lessons.</p>
        ${field('source', 'Recording source', options, sourceIndex)}
        <div class="pair">${field('skill', 'Skill', skills, skill)}${field('mode', 'Mode', modes, mode)}</div>
        <div class="pair">${field('priority', 'Priority', priorities, priority)}${field('pace', 'Practice pace', paces, pace)}</div>
        <div class="sound"><strong class="count" role="status"></strong><p class="description"></p>
          ${button('start', 'Start listening', 'primary')}</div>
        <small>Offline fallback · No listening model is loaded. The adaptive mix puts due words first, then misses, unscored words and older scores. “New” means no prior lab playback in either skill.</small>
        <small>Playback starts count as study contacts or previews for lesson checks. Only completed answers count toward listening scores. Typed answers appear in this round’s feedback and stay out of the saved results.</small>
        <details><summary>Listening results · all sources</summary>${report()}</details>`
      update()
      $('[name=source]').focus()
    }
    function report() {
      const rows = summary(lab.events)
      const requested = Object.keys(lab.contacts).length
      const scored = new Set(lab.events.map(event => event.id)).size
      return `<p>${requested} distinct recordings contacted · ${scored} scored across both skills</p>` +
        rows.map(row => `<div class="report"><strong>${skills[row.skill]} · ${modes[row.mode]}</strong>
        <p>${row.support === 'single' ? 'One play at 1×' : 'Slower or repeated'} · ${row.hits}/${row.n} correct</p>
        ${row.mode === 'assessment' ? `<small>Delayed subset · ${row.retained}/${row.delayed} correct</small>` : ''}</div>`).join('') +
        `<p>${rows.length ? '' : 'No answers yet. '}Delayed assessments start at least 24 hours after a score for this skill and the last lab contact for that word. Study outside the lab may intervene.</p>`
    }
    function available() {
      return queue(pools[sourceIndex].items, history(lab.events, skill), lab.contacts, priority, Date.now())
    }
    function update() {
      sourceIndex = Number($('[name=source]').value)
      skill = $('[name=skill]').value
      mode = $('[name=mode]').value
      priority = $('[name=priority]').value
      pace = $('[name=pace]').value
      $('[name=pace]').disabled = mode === 'assessment'
      const n = available().length
      let count = n ? n + ' eligible · up to 6 per round' : 'No matches. Change the source or priority.'
      if (!n && priority === 'due') {
        const latest = history(lab.events, skill)
        const times = pools[sourceIndex].items.map(({ id }) => dueAt(latest.get(id), lab.contacts[id])).filter(at => at !== null)
        count = times.length ? 'Next check · ' + new Date(Math.min(...times)).toLocaleString()
          : 'Answer a word in this skill first. Delayed checks open after 24 hours.'
      }
      $('.count').textContent = count
      let description = 'One play at 1×. Submit an answer for each word. Feedback follows the round.'
      if (mode === 'practice') {
        description = pace === 'auto'
          ? 'Start with 3 plays at 0.75×. Correct answers reduce help to 2 plays at 0.9× and then 1 at 1×. A miss adds help. Extra plays pause advancement.'
          : paces[pace] + ' for every word. Repeat or slow down before answering.'
      }
      $('.description').textContent = description
      $('[data-act=start]').disabled = !n
    }
    function start() {
      const items = available().slice(0, 6)
      if (!items.length) return update()
      round = { items, results: [], skipped: 0, skill, mode }
      next()
    }
    function next() {
      stop()
      const item = round.items[round.results.length]
      if (!item) return finish()
      const previous = history(lab.events, skill).get(item.id)
      const stage = level(previous, mode, pace)
      const { rate, plays } = steps[stage]
      Object.assign(round, { item, stage, rates: [], started: null, answered: false,
        due: dueAt(previous, lab.contacts[item.id]), options: skill === 'meaning' ? choices(item, clips) : [] })
      panel.innerHTML = `<div class="band"><span class="kicker">${modes[mode]} · ${round.results.length + 1} of ${round.items.length}</span>
        ${button('end', 'End round')}</div>
        <h3>${skills[skill]}</h3>
        <div class="sound"><strong>${rate}× · ${plays} ${plays === 1 ? 'play' : 'plays'}</strong>
          ${button('play', '▶ Play recording', 'primary')}
          <p role="status"></p></div>
        <div class="response"></div>`
      $('[data-act=play]').focus()
    }
    function play(rate, remaining) {
      const current = round
      const playButton = $('[data-act=play]')
      const status = $('[role=status]')
      playButton.disabled = true
      if ($('form')) $('fieldset').disabled = true
      status.textContent = 'Playing at ' + rate + '×…'
      const error = () => {
        stop()
        status.textContent = 'Recording unavailable or interrupted. No answer scored.'
        playButton.hidden = true
        $('.response').innerHTML = button('skip', 'Skip recording')
        $('[data-act=skip]').focus()
      }
      try {
        const player = audio = new Audio()
        player.onerror = error
        player.onended = () => {
          stop()
          current.rates.push(rate)
          if (remaining > 1) return play(rate, remaining - 1)
          status.textContent = current.rates.length + ' played · ' + current.rates.join('×, ') + '×'
          status.setAttribute('role', 'status')
          playButton.hidden = true
          if (!$('form')) answerForm()
          $('fieldset').disabled = false
          $('input').focus()
        }
        player.src = source(current.item.id)
        player.playbackRate = rate
        if (player.playbackRate !== rate) throw Error('Rate unavailable')
        startPlayback(player, () => audio === player && !failed, () => {
          const at = Date.now()
          current.started ??= at
          lab.contacts[current.item.id] = at
          contact(data, current.item.word, at)
          persist()
        }, error)
      } catch { if (!failed) error() }
    }
    function answerForm() {
      const input = skill === 'kana'
        ? '<label>What did you hear? <input type="text" name="kana" lang="ja" autocomplete="off" autocapitalize="off" spellcheck="false" required pattern=".*\\S.*"></label>'
        : round.options.map((value, i) => `<label class="choice"><input type="radio" name="pick" value="${i}" required>${escape(value)}</label>`).join('')
      $('.response').innerHTML = `<form><fieldset><legend>${skill === 'kana' ? 'Enter hiragana or katakana' : 'Select one answer'}</legend>
        ${input}<div class="actions"><button class="primary" type="submit">${mode === 'assessment' ? 'Submit answer' : 'Check answer'}</button>
        ${mode === 'practice' ? button('again', 'Repeat') + button('slow', 'Slow · 0.75×') : ''}
        </div></fieldset></form>`
    }
    function feedback(result) {
      const [ja, en] = result.item.word
      return `<div class="report"><strong>${result.event.ok ? 'Correct' : 'Missed'}</strong>
        <div class="answer" lang="ja">${escape(ja)}</div><p>${escape(en)}</p>
        ${result.event.ok ? '' : '<p>Your answer · ' + escape(result.answer) + '</p>'}
        <small>${result.event.delayed ? 'Delayed assessment · ' : ''}${result.event.rates.join('×, ')}×</small></div>`
    }
    function submit(event) {
      event.preventDefault()
      if (failed || audio || !round || round.answered || !round.rates.length) return
      const form = new FormData(event.target)
      const answer = skill === 'kana' ? form.get('kana') : round.options[form.get('pick')]
      if (!answer?.trim()) return
      round.answered = true
      const result = { item: round.item, answer, event: outcome(round, answer, Date.now()) }
      round.results.push(result)
      lab.events.push(result.event)
      persist()
      if (failed) return
      if (mode === 'assessment') return next()
      $('.response').innerHTML = feedback(result) + button('next', round.results.length === round.items.length ? 'See results' : 'Next word', 'primary')
      $('[data-act=next]').focus()
    }
    function finish() {
      stop()
      const { results, skipped, items } = round
      const correct = results.filter(r => r.event.ok).length
      panel.innerHTML = `<h3>${skills[skill]} · ${modes[mode]}</h3>
        <p>${correct} of ${results.length} correct · ${skipped} skipped · ${items.length - results.length} unanswered</p>
        ${button('setup', 'Back to listening lab', 'primary')}
        ${results.map(feedback).join('')}`
      round = null
      $('[data-act=setup]').focus()
    }
    function pause() {
      if (audio) {
        stop()
        setup()
      }
    }
    dialog.addEventListener('close', () => {
      stop()
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('pagehide', pause)
      dialog.remove()
      active = null
    }, { once: true })
    function visibility() { if (document.hidden) pause() }
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('pagehide', pause)
    dialog.addEventListener('change', e => { if (e.target.matches('select')) update() })
    dialog.addEventListener('submit', submit)
    dialog.addEventListener('click', e => {
      const action = e.target.closest('[data-act]')?.dataset.act
      if (action === 'close') return dialog.close()
      if (failed) return
      if (action === 'setup') setup()
      if (action === 'end') finish()
      if (action === 'start') start()
      if (action === 'skip') {
        round.skipped++
        round.items.splice(round.results.length, 1)
        next()
      }
      if (action === 'next') next()
      if (action === 'play') play(steps[round.stage].rate, steps[round.stage].plays)
      if (action === 'again') play(steps[round.stage].rate, 1)
      if (action === 'slow') play(0.75, 1)
    })
    if (typeof stopAudio === 'function') stopAudio()
    document.body.append(dialog)
    active = dialog
    dialog.showModal()
    setup()
  }
  window.Ear = { open, _test: { catalog, sources, choices, queue, history, level, dueAt, outcome, summary, source, contact, startPlayback, day } }
})()
