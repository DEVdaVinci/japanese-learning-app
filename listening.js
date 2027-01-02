// Listening lab for the bundled Japanese recordings.
;(() => {
  'use strict'
  const day = 86400000
  const skills = { meaning: 'Choose the meaning', kana: 'Type the kana' }
  const modes = { practice: 'Practice', assessment: 'Assessment' }
  const priorities = { mixed: 'Adaptive mix', due: 'Due for a delayed check', misses: 'Last answer missed', fresh: 'No score yet', new: 'No recorded word contact' }
  const steps = [{ rate: 0.75, plays: 3 }, { rate: 0.9, plays: 2 }, { rate: 1, plays: 1 }]
  const paces = { auto: 'Adapt to my answers', 0: 'Slow · 3 plays at 0.75×', 1: 'Steady · 2 plays at 0.9×', 2: 'Original · 1 play at 1×' }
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

  // A shared reading can have different glosses in imported lists. Match the
  // bundled spelling, and distinguish word contact from hearing this recording.
  function exposure(clips, data, practice) {
    const ids = new Map(clips.map(({id,word}) => [kana(word[0]),id]))
    const valid = new Set(ids.values())
    const words = {}, recordings = {}
    function include(id, at, recorded) {
      if (!valid.has(id) || !Number.isFinite(at) || at <= 0) return
      words[id] = Math.max(words[id] || 0,at)
      if (recorded) recordings[id] = Math.max(recordings[id] || 0,at)
    }
    function identify(value) {
      if (typeof value === 'string') {
        try { value = JSON.parse(value) } catch { return }
      }
      if (Array.isArray(value) && typeof value[0] === 'string') return ids.get(kana(value[0]))
    }
    for (const [id,at] of Object.entries(data.ear?.contacts || {})) {
      include(id,at,true)
    }
    for (const event of data.ear?.events || []) include(event.id,event.at,true)
    for (const entry of data.playbackLog || []) {
      // A confirmed start counts even if the app was closed before completion.
      if (!entry || !['started','completed','interrupted','failed'].includes(entry.status)) continue
      include(identify(entry?.word),entry?.startedAt,entry?.lang === 'ja' && entry.source === 'recording')
    }
    for (const events of [practice, data.previews, data.abilities?.events]) {
      for (const event of events || []) {
        const id = identify(event?.key ?? event?.word)
        include(id,event?.at,event?.lang === 'ja' && event.source === 'recording')
        for (const play of event?.plays || []) {
          include(id,play.at,play.lang === 'ja' && play.source === 'recording')
        }
      }
    }
    return {words,recordings}
  }

  // An interrupted prompt or work on the other skill restarts the delay.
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
      delayed: mode === 'assessment' && due !== null && started >= due,
      priorWord: round.priorWord, priorClip: round.priorClip
    }
  }

  function summary(events) {
    const rows = new Map()
    for (const e of events) {
      const known = typeof e.priorWord === 'boolean' && typeof e.priorClip === 'boolean'
      const familiarity = !known ? 'legacy' : e.priorClip ? 'clip' : e.priorWord ? 'word' : 'first'
      const rates = Array.isArray(e.rates) && e.rates.length ? e.rates.join('×, ') + '×' : 'Speed unknown'
      const key = [e.skill, e.mode, e.support, familiarity, rates].join('/')
      if (!rows.has(key)) rows.set(key, { skill: e.skill, mode: e.mode, support: e.support, n: 0, hits: 0, delayed: 0, retained: 0 })
      const row = rows.get(key)
      row.familiarity = familiarity
      row.rates = rates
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
        repeated: true, plays: [{ lang: 'ja', at, source: 'recording' }] })
    } else {
      ;(data.previews ??= []).push({ at, key, lang: 'ja', source: 'recording' })
    }
  }

  // Personal models never enter the shared course bank, listening queue or profile.
  function personalPrompts(lists) {
    const prompts = new Map()
    for (const list of lists) {
      if (list.id?.startsWith('genki3-')) continue
      for (const word of list.words) {
        const [ja,en] = word
        if (!ja.trim() || !en.trim()) continue
        prompts.set(JSON.stringify([ja,en]), ja + ' · ' + en)
      }
    }
    return prompts
  }

  // The clip library is shared by installations that restore a different study
  // profile. Require the exact pair in both lists before changing eligibility.
  // Only scheduling and delayed eligibility use this overlay. Dates, labels
  // and the saved prior-word and prior-recording flags stay profile-specific.
  function scheduledContacts(clips, prompts, words, privateStarts) {
    const times = {...words}
    for (const {id,word} of clips) {
      const key = JSON.stringify(word.slice(0,2))
      const at = privateStarts.get(key)
      if (prompts.has(key) && Number.isFinite(at) && at > 0) times[id] = Math.max(times[id] || 0,at)
    }
    return times
  }

  function referenceStore(operation) {
    return new Promise((resolve,reject) => {
      let blocked = false
      const request = indexedDB.open('jla-personal-references',1)
      request.onupgradeneeded = () => request.result.createObjectStore('clips')
      request.onerror = request.onblocked = () => {
        blocked = true
        reject(Error('Reference storage unavailable'))
      }
      request.onsuccess = () => {
        const db = request.result
        if (blocked) return db.close()
        const tx = db.transaction('clips','readwrite')
        db.close()
        const store = tx.objectStore('clips')
        let result
        try { result = operation(store) }
        catch (error) { tx.abort(); reject(error); return }
        tx.oncomplete = () => resolve(result.result)
        tx.onabort = () => reject(tx.error)
      }
    })
  }

  function checkFile(file) {
    if (!file || file.size < 1 || file.size > 4 * 1024 * 1024 ||
        !(file.type === 'audio/mpeg' || !file.type && /\.mp3$/i.test(file.name))) {
      throw Error('Choose one nonempty MP3 up to 4 MiB.')
    }
  }

  // These are optional learner descriptions of one local file. Playback
  // rate is an observed player setting, never a claim about how fast someone spoke.
  const conditions = {speaker:'Speaker alias',accent:'Accent',style:'Speaking style'}
  const conditionKeys = Object.keys(conditions)
  function clipLabels(labels) {
    return Object.fromEntries(conditionKeys.map(k => {
      const value = typeof labels?.[k] === 'string' ? labels[k].trim().replace(/\s+/gu,' ').slice(0,40) : ''
      return [k,value.toLowerCase() === 'unknown' ? '' : value]
    }))
  }
  function practiceStart(saved, at, rate) {
    const speeds = {...saved.speeds}
    if (rate === 1 || rate === 0.75) speeds[rate] = (speeds[rate] || 0)+1
    return {...saved,starts:saved.starts+1,last:at,rate,speeds}
  }
  function practiceGroups(rows, prompts, filters = {}) {
    const groups = new Map()
    for (const row of rows) {
      if (!prompts.has(row.key)) continue
      const labels = clipLabels(row.labels)
      if (conditionKeys.some(k => filters[k] != null && filters[k] !== labels[k])) continue
      const key = JSON.stringify(labels)
      if (!groups.has(key)) groups.set(key,{labels,items:[],original:0,adjusted:0,earlier:0})
      const group = groups.get(key)
      group.items.push(row)
      const original = row.speeds?.[1] ?? 0
      const adjusted = row.speeds?.[0.75] ?? 0
      group.original += original
      group.adjusted += adjusted
      group.earlier += Math.max(0,row.starts-original-adjusted)
    }
    return [...groups.values()]
  }

  let active
  function open({ data, save }) {
    if (active) return active.focus()
    const clips = catalog(genki, nativeReadings)
    const pools = sources(clips, data.lists ?? [])
    const lab = data.ear ??= { events: [], contacts: {} }
    const prior = exposure(clips, data, typeof log === 'undefined' ? [] : log)
    const personal = personalPrompts(data.lists || [])
    const privateStarts = new Map()
    const schedule = () => scheduledContacts(clips,personal,prior.words,privateStarts)
    let loadingHistory = true
    referenceStore(store => store.getAll()).then(rows => {
      for (const row of rows) {
        if (personal.has(row.key)) privateStarts.set(row.key,row.last)
      }
    }).catch(() => {
      if (dialog.open) $('.status').textContent = 'Personal playback history unavailable. Prior exposure may be incomplete.'
    }).finally(() => {
      loadingHistory = false
      if (dialog.open && $('[name=source]')) update()
    })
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
      .ear select,.ear .references input{max-width:100%}
      .ear .references,.ear .preview,.ear .stored{display:grid;gap:12px;min-width:0}
      .ear .tags[hidden]{display:none}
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
        <small>Start with meanings, then type kana. After 24 hours, choose Assessment and Due for a delayed check. Each word has one bundled recording. Voice, accent and speaking style are unlabelled. Speed changes playback only.</small>
        <small>The adaptive mix puts due words first, then misses, unscored words and older scores. Word history includes study, previews and confirmed playback on this profile.</small>
        <small>Playback starts count as study contacts or previews for lesson checks. Only completed answers count toward listening scores. Typed answers appear in this round’s feedback and stay out of the saved results.</small>
        <details><summary>Listening results · lesson recordings</summary>${report()}</details>
        ${button('references','Personal audio practice')}`
      update()
      $('[name=source]').focus()
    }
    function references() {
      stop()
      const prompts = personal
      panel.innerHTML = `<h3>Personal audio practice</h3>
        <p>Choose a word from your own lists and an MP3 you have permission to use. Check the match by ear. The voice, accent and answer are unverified. This practice earns no score.</p>
        <small>Previews are temporary. Saving keeps the prompt, audio, optional labels and playback history on this device across profile switches and restores. Anyone using this browser profile or installation can access them. Profile backups, research exports and transfers exclude them. Removing the clip deletes its labels and history.</small>
        <div class="references"></div>
        <details><summary>Saved personal clips</summary>
          <div class="filters"></div><div class="stored"></div></details>
        ${button('setup','Back to listening lab')}`
      const area = $('.references')
      const stored = $('.stored')
      const filters = $('.filters')
      const selected = {}
      const describe = labels => conditionKeys.map(k => conditions[k]+' · '+escape(labels[k] || 'Unknown')).join(' / ')
      if (!prompts.size) area.textContent = 'Add a personal vocabulary list first. You can still remove saved clips below.'
      else {
        area.innerHTML = `${field('prompt','Japanese and meaning',[...prompts.values()],0)}
          <label>Local MP3 · up to 4 MiB<input type="file" accept="audio/mpeg"></label>
          <div class="preview"></div>
          <label><input type="checkbox" name="keep"> I have permission to keep this recording on this device.</label>
          ${button('keep','Save this clip locally')}`
      }
      const keys = [...prompts.keys()]
      let preview, file, binding, version = 0, record
      function clear() {
        version++
        stop()
        if (preview) URL.revokeObjectURL(preview)
        preview = file = binding = record = null
        if (area.querySelector('input')) {
          area.querySelector('input[type=file]').value = ''
          area.querySelector('[name=keep]').checked = false
          area.querySelector('.preview').replaceChildren()
          area.querySelector('[data-act=keep]').disabled = true
        }
      }
      const prompt = () => keys[Number(area.querySelector('select').value)]
      function show(key, blob, saved) {
        clear()
        binding = key
        file = blob
        record = saved || {key, blob, starts:0}
        preview = URL.createObjectURL(blob)
        const chosen = area.querySelector('.preview')
        chosen.innerHTML = `<p>Unverified personal clip · ${escape(prompts.get(key))}</p>
          ${field('speed','Playback speed',{original:'Original · 1×',slow:'Adjusted · 0.75×'},'original')}
          ${button('preview','Play personal clip')}${button('silence','Stop playback')}
          <label><input type="checkbox" name="tag"> Include my own listening labels when saving</label>
          <fieldset class="tags" hidden><legend>Optional labels</legend>
            <small>Use an alias instead of a real name. Leave uncertain details blank. Labels come from you and are unverified. Changing labels keeps earlier starts separate.</small>
            ${conditionKeys.map(k=>`<label>${conditions[k]}<input name="${k}" maxlength="40" autocomplete="off" placeholder="Unknown"></label>`).join('')}
          </fieldset>`
        if (saved?.labels) {
          chosen.querySelector('[name=tag]').checked = true
          chosen.querySelector('.tags').hidden = false
          const labels = clipLabels(saved.labels)
          for (const k of conditionKeys) chosen.querySelector('[name='+k+']').value = labels[k]
        }
      }
      function notice(text) { if (panel.contains(stored)) $('.status').textContent = text }
      async function refresh() {
        try {
          const saved = await referenceStore(store => store.getAll())
          if (!panel.contains(stored)) return
          filters.replaceChildren()
          const groups = practiceGroups(saved,prompts)
          if (groups.length) {
            filters.innerHTML = '<p>Filter practice by your own labels. These counts show playback starts, including interrupted plays. They do not measure understanding.</p>'
            for (const k of conditionKeys) {
              const values = [...new Set(groups.map(g => g.labels[k]))]
              const index = values.indexOf(selected[k])
              if (index < 0) delete selected[k]
              const box = document.createElement('div')
              box.innerHTML = field('filter-'+k,conditions[k],['All',...values.map(v=>v || 'Unknown')],index+1)
              box.querySelector('select').onchange = e => {
                selected[k] = values[Number(e.target.value)-1]
                renderRows()
              }
              filters.append(box)
            }
          }
          function renderRows() {
            stored.replaceChildren()
            const matching = practiceGroups(saved,prompts,selected)
            if (groups.length && !matching.length) stored.textContent = 'No matching clips. Change a filter above.'
            for (const group of matching) {
              const header = document.createElement('div')
              header.className = 'report'
              header.innerHTML = `<strong>${describe(group.labels)}</strong>
                <p>${group.items.length} ${group.items.length===1?'clip':'clips'} · Starts at 1× · ${group.original} · Starts at 0.75× · ${group.adjusted}</p>
                ${group.earlier ? '<small>Earlier starts with unknown speed or labels · '+group.earlier+'</small>' : ''}`
              stored.append(header)
              group.items.forEach(addRow)
            }
            saved.filter(row => !prompts.has(row.key)).forEach(addRow)
          }
          renderRows()
          if (!saved.length) stored.textContent = 'No personal clips saved.'
          function addRow({key,starts,last,rate}) {
            const row = document.createElement('div')
            const caption = prompts.get(key)
            row.innerHTML = `<p>${escape(caption || 'Clip without a matching prompt · '+(stored.children.length+1))}</p>
              ${caption ? `<small>${starts} playback starts${last ? ' · Latest '+new Date(last).toLocaleString()+' · '+rate+'×' : ''}</small>` : ''}
              ${caption ? button('load','Use saved clip') : ''}${button('remove','Remove clip')}`
            row.onclick = async e => {
              if (e.target.dataset.act === 'remove' && confirm('Remove this saved clip permanently?')) {
                try {
                  if (binding === key) clear()
                  await referenceStore(store => store.delete(key))
                  privateStarts.delete(key)
                  if (dialog.open && $('[name=source]')) update()
                  notice('Saved clip removed.')
                  await refresh()
                } catch { notice('Could not remove this clip.') }
              } else if (e.target.dataset.act === 'load') {
                clear()
                area.querySelector('select').value = keys.indexOf(key)
                const requested = version
                try {
                  const saved = await referenceStore(store => store.get(key))
                  if (panel.contains(stored) && requested === version && saved) show(key,saved.blob,saved)
                  if (!saved) notice('Clip removed. Reopen personal practice to refresh.')
                } catch { notice('Could not open this clip.') }
              }
            }
            stored.append(row)
          }
        } catch { stored.textContent = 'Local storage unavailable. You can still practise for this visit.' }
      }
      if (prompts.size) {
        clear()
        area.onchange = e => {
          notice('')
          if (e.target.name === 'prompt') clear()
          if (e.target.name === 'speed') stop()
          if (e.target.name === 'tag') area.querySelector('.tags').hidden = !e.target.checked
          if (e.target.type === 'file') {
            const chosen = e.target.files[0]
            clear()
            try { checkFile(chosen); show(prompt(),chosen.slice(0,chosen.size,'audio/mpeg')) }
            catch (error) { notice(error.message) }
          }
          area.querySelector('[data-act=keep]').disabled = !file || !area.querySelector('[name=keep]').checked
        }
        area.onclick = async e => {
          const action = e.target.dataset.act
          if (!file || binding !== prompt()) return
          if (action === 'silence') stop()
          if (action === 'preview') {
            stop()
            const player = audio = new Audio(preview)
            player.playbackRate = area.querySelector('[name=speed]').value === 'slow' ? 0.75 : 1
            player.onended = () => { if (audio === player) stop() }
            player.onerror = () => {
              if (audio !== player) return
              stop()
              notice('Unable to play this clip. Try a different MP3.')
            }
            try { await player.play() } catch { player.onerror?.(); return }
            if (audio !== player) return
            const at = Date.now(), rate = player.playbackRate
            privateStarts.set(binding,at)
            record = practiceStart(record,at,rate)
            if (record.id) {
              const {key,id} = record
              try {
                await referenceStore(store => {
                  const read = store.get(key)
                  read.onsuccess = () => {
                    const saved = read.result
                    // A concurrent remove or replacement must win over a late playback.
                    if (saved?.id === id) store.put(practiceStart(saved,at,rate),key)
                  }
                  return read
                })
                await refresh()
              } catch { notice('Playback started. Could not update local history.') }
            }
          }
          if (action === 'keep' && area.querySelector('[name=keep]').checked) {
            if (!confirm('Save or replace the local clip for '+prompts.get(binding)+'?')) return
            const key = binding, blob = file
            try {
              const saved = {...record,id:crypto.randomUUID()}
              const labels = area.querySelector('[name=tag]').checked
                ? clipLabels(Object.fromEntries(conditionKeys.map(k => [k,area.querySelector('[name='+k+']').value])))
                : clipLabels()
              if (record.id && JSON.stringify(clipLabels(record.labels)) !== JSON.stringify(labels)) delete saved.speeds
              if (Object.values(labels).some(Boolean)) saved.labels = labels
              else delete saved.labels
              await referenceStore(store => store.put(saved,key))
              if (!saved.last) privateStarts.delete(key)
              if (file === blob) clear()
              notice('Personal clip saved locally.')
              await refresh()
            } catch { notice('Unable to save. Check local storage and try again.') }
          }
        }
      }
      refresh()
      return clear
    }
    function report() {
      const rows = summary(lab.events)
      const labels = { first: 'No earlier word contact logged', word: 'Prior word contact · no confirmed clip',
        clip: 'Previously played recording', legacy: 'Earlier result · prior contact unknown' }
      const requested = Object.keys(lab.contacts).length
      const scored = new Set(lab.events.map(event => event.id)).size
      return `<p>${requested} distinct recordings contacted · ${scored} scored across both skills</p>` +
        rows.map(row => `<div class="report"><strong>${skills[row.skill]} · ${modes[row.mode]}</strong>
        <p>${labels[row.familiarity]} · ${row.hits}/${row.n} correct</p>
        <p>${row.support === 'single' ? 'One play at 1×' : 'Slower or repeated · ' + escape(row.rates)}</p>
        ${row.mode === 'assessment' ? `<small>Delayed subset · ${row.retained}/${row.delayed} correct</small>` : ''}</div>`).join('') +
        `<p>${rows.length ? '' : 'No answers yet. '}New delayed checks require 24 hours since both the last score in this skill and the latest logged word contact. Older results used lab history alone. Interrupted starts reset the wait and receive no score. Earlier history can be incomplete.</p>`
    }
    function available() {
      return queue(pools[sourceIndex].items, history(lab.events, skill), schedule(), priority, Date.now())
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
        const timesByWord = schedule()
        const times = pools[sourceIndex].items.map(({ id }) => dueAt(latest.get(id), timesByWord[id])).filter(at => at !== null)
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
      $('[data-act=start]').disabled = loadingHistory || !n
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
        priorWord: prior.words[item.id] != null, priorClip: prior.recordings[item.id] != null,
        due: dueAt(previous, schedule()[item.id]), options: skill === 'meaning' ? choices(item, clips) : [] })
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
      if (audio || failed || !round || round.answered) return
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
        player.onerror = () => { if (audio === player) error() }
        player.onended = () => {
          if (audio !== player || current !== round || failed) return
          if (player.playbackRate !== rate || current.started === null) return error()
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
          prior.words[current.item.id] = prior.recordings[current.item.id] = at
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
        if (!clearReference) setup()
      }
    }
    let clearReference
    dialog.addEventListener('close', () => {
      clearReference?.()
      stop()
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('pagehide', pause)
      dialog.remove()
      active = null
    }, { once: true })
    function visibility() { if (document.hidden) pause() }
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('pagehide', pause)
    dialog.addEventListener('change', e => { if (e.target.matches('select') && $('[name=source]')) update() })
    dialog.addEventListener('submit', submit)
    dialog.addEventListener('click', e => {
      const action = e.target.closest('[data-act]')?.dataset.act
      if (action === 'close') return dialog.close()
      if (failed) return
      if (action === 'references') clearReference = references()
      if (action === 'setup') {
        clearReference?.()
        clearReference = null
        $('.status').textContent = ''
        setup()
      }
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
  window.Ear = { open, _test: { catalog, sources, choices, queue, history, level, dueAt, outcome, summary, source, contact, startPlayback, exposure, personalPrompts, scheduledContacts, checkFile, clipLabels, practiceStart, practiceGroups, day } }
})()
