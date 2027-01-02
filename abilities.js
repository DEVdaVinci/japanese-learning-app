// Word skills share the vocabulary key and grading rules used during study.
;(() => {
  'use strict'

  const skills = {
    reading: 'Reading',
    listening: 'Listening',
    production: 'Unaided production',
    context: 'Use in context'
  }

  const levels = ['No streak', 'Building', 'Reliable', 'Secure']
  const defaults = {thresholds:[1, 3, 5], goal:2}
  const esc = escapeText

  // A frame belongs to a sense, even when several entries share a spelling.
  const frames = [
    ['みず','water','のどがかわいた。冷たい ___ をください。','I’m thirsty. Please give me cold water.'],
    ['おちゃ','tea','朝はコーヒーより ___ をよく飲みます。','In the morning I drink tea more often than coffee.'],
    ['ごはん','rice','カレーを白い ___ にかけます。','I pour curry over white rice.'],
    ['さかな','fish','海で大きい ___ をつりました。','I caught a big fish in the sea.'],
    ['たまご','egg','朝ごはんに ___ を二つ焼きます。','I fry two eggs for breakfast.'],
    ['パン','bread','パン屋で焼きたての ___ を買います。','I buy fresh bread at the bakery.'],
    ['りんご','apple','赤い ___ の皮をむきます。','I peel a red apple.'],
    ['いちご','strawberry','ケーキに赤い ___ をのせます。','I put a red strawberry on the cake.'],
    ['しお','salt','スープに ___ を少し入れます。','I add a little salt to the soup.'],
    ['さとう','sugar','コーヒーに甘い ___ を入れます。','I put sweet sugar in my coffee.'],
    ['ぎゅうにゅう','milk','シリアルに ___ をかけます。','I pour milk over cereal.'],
    ['コーヒー','coffee','毎朝、熱い ___ を一杯飲みます。','Every morning I drink a cup of hot coffee.'],
    ['がくせい','student','私は会社員ではありません。まだ ___ です。','I don’t work for a company. I’m still a student.'],
    ['だいがく','university','高校を出て、___ に入ります。','After high school I enter university.'],
    ['こうこう','high school','中学校の次は ___ です。','High school comes after middle school.'],
    ['だいがくせい','university student','兄は今、___ です。','My older brother is a university student now.'],
    ['りゅうがくせい','exchange student','カナダから来た ___ です。','I’m an exchange student from Canada.'],
    ['せんせい','teacher','日本語の ___ に質問します。','I ask my Japanese teacher a question.'],
    ['せんこう','major','私の ___ は文学です。','My major is literature.'],
    ['わたし','I','___ はミナです。よろしく。','I’m Mina. Nice to meet you.'],
    ['ともだち','friend','休みに ___ と遊びました。','I spent the holiday with a friend.'],
    ['なまえ','name','ここにお ___ を書いてください。','Please write your name here.'],
    ['でんわ','telephone','___ が鳴っています。','The telephone is ringing.'],
    ['ほん','book','図書館で ___ を一冊借りました。','I borrowed one book from the library.'],
    ['ねこ','cat','___ がにゃあと鳴きました。','The cat meowed.'],
    ['いぬ','dog','毎日 ___ と散歩します。','I walk with my dog each day.']
  ]
  const examples = new Map(frames.map(row => [wordKey(row), row.slice(2)]))

  function settings(state) {
    const {thresholds, goal} = state
    const valid = Array.isArray(thresholds) && thresholds.length === 3 &&
      thresholds.every((n,i) => Number.isInteger(n) && n > (thresholds[i-1] || 0) && n <= 100)
    return {
      thresholds:valid ? thresholds : defaults.thresholds,
      goal:[1,2,3].includes(goal) ? goal : defaults.goal
    }
  }

  function legacySkill(e) {
    if (e.kind === 'choice') return 'recognition'
    if (e.kind === 'meaning') return 'reading'
    if (['spelling','retry','review'].includes(e.kind)) return 'production'
    if (!['initial','corrective'].includes(e.kind)) return null
    if (e.mode === 'en' || e.mode === 'sayEn') {
      if (e.cue === 'audio' && !e.readInstead) return 'listening'
      if (['text','both','copy'].includes(e.cue) || e.readInstead) return 'reading'
    }
    if (['kana','ink','roma','sayJa'].includes(e.mode) && ['text','audio','both','copy'].includes(e.cue))
      return 'production'
    return null
  }

  function evidence(event, direct) {
    const skill = direct ? event.skill : legacySkill(event)
    if (!Object.hasOwn(skills,skill) && skill !== 'recognition') return null
    // Older confirmations omit the word key. When present it must identify
    // this prompt, not a neighbouring word heard in the same practice block.
    const heard = direct ? event.played === true :
      event.plays?.some(p => p.lang === 'ja' && (!p.word || p.word === event.key))
    let reason = ''
    if (event.assisted || event.cue === 'copy' || event.hinted ||
        (event.choice || event.mode === 'choice') && skill !== 'recognition') reason = 'Used help'
    else if (event.selfChecked || event.selfRated || ['sayEn','sayJa'].includes(event.mode)) reason = 'Self-check or transcript'
    else if (event.skipped || typeof event.answer === 'string' && !event.answer.trim()) reason = 'Skipped'
    else if (event.verified === false || event.unverified || typeof event.ok !== 'boolean' ||
      (event.verdict && event.verdict !== (event.ok ? 'correct' : 'incorrect')) ||
      (direct && event.verified !== true)) reason = 'Unverified'
    else if (skill === 'listening' && (!heard || event.readInstead)) reason = 'Audio unconfirmed'
    return {skill, at:event.at, source:direct ? 'Skill check' : event.kind, ok:reason ? null : event.ok, reason}
  }

  function summarize(events, checks, config) {
    const history = [...events.map(e => evidence(e,false)), ...checks.map(e => evidence(e,true))]
      .filter(Boolean).sort((a,b) => a.at-b.at)
    const scores = {}
    for (const skill of Object.keys(skills)) {
      const attempts = history.filter(e => e.skill === skill && e.ok !== null)
      let streak = 0
      for (const attempt of attempts) streak = attempt.ok ? streak+1 : 0
      const level = config.thresholds.filter(n => streak >= n).length
      scores[skill] = {level, streak, total:attempts.length, right:attempts.filter(e => e.ok).length}
    }
    return {scores, history, level:Math.min(...Object.values(scores).map(s => s.level))}
  }

  function gradeCheck(word, words, skill, input, played) {
    const english = skill === 'listening' || skill === 'reading'
    const result = (verdict, message) => ({verdict, message, verified:verdict === 'correct' || verdict === 'incorrect'})
    if (!input.trim()) return result('skipped','Skipped')
    if (skill === 'listening' && !played) return result('unverified','Playback unconfirmed')
    const mode = english ? 'en' : 'kana'
    const matches = candidate => matchesStep(candidate,mode,input,words)
    // A second valid reading of the same prompt must not be scored as a miss.
    const prompt = english ? 0 : 1
    if (skill !== 'context' && words.some(w => wordKey(w) !== wordKey(word) && norm(w[prompt]) === norm(word[prompt]) && matches(w)))
      return result('unverified','More than one possible target')
    if (matches(word)) return result('correct','Correct')
    // An imported gloss list can be incomplete. A known competing answer is
    // a miss, but an unknown translation or alternate spelling needs review.
    const other = words.some(matches)
    const alias = english && word.slice(2).some(a => norm(a) === norm(input))
    if (alias || (english && !other) || (!english && /\p{Script=Han}/u.test(input)))
      return result('unverified','Outside the accepted answers')
    return result('incorrect','Try again')
  }
  function contextFor(state, word) {
    const key = wordKey(word)
    const custom = state.frames?.[key]
    return custom || examples.get(key)?.join('  /  ')
  }

  function profile(data, events) {
    const state = data.abilities || {}
    const config = settings(state)
    const index = typeof historyIndex !== 'undefined' && historyIndex && typeof log !== 'undefined' && events === log
      ? historyIndex : practiceIndex(events)
    const checks = new Map()
    for (const event of state.events || []) {
      if (!checks.has(event.key)) checks.set(event.key, [])
      checks.get(event.key).push(event)
    }

    function describe(word) {
      const key = wordKey(word)
      return {word, key, ...summarize(index.lookup(key)?.events || [], checks.get(key) || [], config)}
    }
    return {config, describe}
  }

  function button(action, label, style='secondary') {
    return `<button type="button" class="${style}" data-skill-action="${action}">${esc(label)}</button>`
  }

  function options(items, selected) {
    return items.map((text,i) => `<option value="${i}" ${selected===i?'selected':''}>${esc(text)}</option>`).join('')
  }

  function open({data, log, save}) {
    const previous = document.querySelector('dialog.word-skills[open]')
    if (previous) return previous
    const dialog = document.createElement('dialog')
    dialog.className = 'word-skills'
    dialog.setAttribute('aria-labelledby','skills-title')
    dialog.innerHTML = `<style>
      .word-skills{width:min(800px,calc(100% - 20px));max-height:92dvh;padding:0;border:1px solid var(--line);
        border-radius:18px;background:var(--paper);color:var(--ink);overflow-wrap:anywhere}
      .word-skills::backdrop{background:#102b29aa}
      .word-skills .line{display:flex;flex-wrap:wrap;gap:10px;justify-content:space-between;align-items:center}
      .word-skills .top{position:sticky;top:0;background:var(--paper);border-bottom:1px solid var(--line);padding:10px 18px;z-index:1}
      .word-skills article{padding:clamp(14px,4vw,26px)}
      .word-skills .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,210px),1fr));gap:12px;margin:15px 0}
      .word-skills .cell{border:1px solid var(--line);border-radius:12px;padding:14px;background:#fffefa;text-align:left}
      .word-skills button.cell:hover{border-color:var(--ink);background:var(--pale)}
      .word-skills summary{cursor:pointer;font-weight:600;padding:10px 0}
      .word-skills progress{width:100%;accent-color:var(--ink);height:10px}
      .word-skills .entry{border-top:1px solid var(--line);width:100%;border-radius:0;text-align:left;padding:14px 2px}
      .word-skills input[type=number]{display:block;max-width:100%;width:100%;border:1px solid #a9bcb3;border-radius:8px;padding:9px}
      .word-skills .field{margin:16px 0;display:block}
      .word-skills .question{font-size:clamp(24px,5vw,36px);margin:22px 0}
      .word-skills h2:focus{outline:none}
    </style>
    <div class="line top"><strong id="skills-title">Vocabulary skills</strong>${button('close','Close')}</div>
    <article></article><p class="bad" role="alert"></p>`
    const area = dialog.querySelector('article')
    const alert = dialog.querySelector('[role=alert]')
    const get = selector => area.querySelector(selector)
    let list = data.selected || 0
    let filter = '', current, rows, config, busy = false
    let queue = [], played = false, stop = () => {}

    function render(html) {
      stop()
      alert.textContent = ''
      area.innerHTML = html
      dialog.scrollTop = 0
      const title = get('h2')
      title.tabIndex = -1
      title.focus({preventScroll:true})
    }

    async function commit(changes, done) {
      if (busy) return
      busy = true
      const prior = data.abilities
      data.abilities = {...prior,...changes}
      try {
        await save()
      } catch {
        data.abilities = prior
        alert.textContent = 'Could not save progress. Check local storage and try again.'
        return
      } finally {
        busy = false
      }
      if (dialog.open) done()
    }

    function showRows() {
      const target = config.thresholds[config.goal-1]
      const search = norm(filter)
      get('.entries').innerHTML = rows.map(({word,level,scores},i) => {
        if (!word.some(value => norm(value).includes(search))) return ''
        const count = Object.values(scores).filter(s => s.streak >= target).length
        return `<button type="button" class="entry line" data-skill-action="word/${i}">
          <span><span lang="ja" class="big">${esc(word[0])}</span> · ${esc(word[1])}</span>
          <span class="tag">${levels[level]} · ${count}/4 at goal</span></button>`
      }).join('') || '<p>No matching words.</p>'
    }

    function overview() {
      const report = profile(data,log)
      config = report.config
      const words = data.lists[list]?.words || []
      rows = Array.from(new Map(words.map(word => [wordKey(word),word])).values(),report.describe)
      const {thresholds, goal} = config
      const reached = rows.filter(r => r.level >= goal).length
      const cards = Object.entries(skills).map(([id,name]) => {
        const count = rows.filter(r => r.scores[id].level >= goal).length
        const available = id === 'context' ? rows.filter(r => contextFor(data.abilities || {},r.word)).length : rows.length
        return `<button type="button" class="cell" data-skill-action="start/${id}" ${available?'':'disabled'}>
          ${name} → <small>${count}/${rows.length} at goal</small>
          <progress aria-label="${name} at goal" value="${count}" max="${rows.length || 1}"></progress>
          ${id==='context'?`<small>${available} sentence prompts</small>`:''}</button>`
      }).join('')
      render(`<div class="kicker">All four skills · ${levels[goal]}</div>
        <h2>${reached} of ${rows.length} words at goal</h2>
        <label>Vocabulary list<select id="skills-list">${options(data.lists.map(l => l.name),list)}</select></label>
        <details><summary>Goal · ${thresholds[goal-1]} correct in a row per skill</summary>
          <form id="skills-goal"><p>Set increasing streaks from 1 to 100. A checked miss resets that skill’s streak. Skips and unverified answers earn no credit.</p>
          <div class="grid">${thresholds.map((n,i) => `<label>${levels[i+1]}<input type="number" min="1" max="100" required value="${n}"></label>`).join('')}</div>
          <label>Target level<select>${options(levels.slice(1),goal-1)}</select></label>
          <div class="actions"><button class="primary">Apply goal</button></div></form></details>
        <hr><h2>Check a skill</h2><p>Start with the shortest streaks in this list. Each word appears once per round.</p>
        <div class="grid">${cards}</div>
        <p>Open a word to review its evidence or add a sentence with a blank for context practice.</p>
        <label class="field">Find a word or meaning<input type="text" id="skills-search" value="${esc(filter)}"></label>
        <div class="entries"></div>`)
      showRows()
      get('#skills-search').oninput = e => {filter = e.target.value; showRows()}
      get('#skills-list').onchange = e => {list = Number(e.target.value); filter = ''; overview()}
      get('#skills-goal').onsubmit = e => {
        e.preventDefault()
        const thresholds = Array.from(e.target.querySelectorAll('input'), input => input.valueAsNumber)
        if (thresholds[0] >= thresholds[1] || thresholds[1] >= thresholds[2]) {
          alert.textContent = 'Increase the streak required for each successive level.'
          return
        }
        commit({thresholds, goal:Number(get('#skills-goal select').value)+1},overview)
      }
    }
    function detail(index) {
      const {word, key, scores, history, level} = rows[index]
      const target = config.thresholds[config.goal-1]
      const cards = Object.entries(skills).map(([id,name]) => {
        const s = scores[id]
        return `<section class="cell"><strong>${name}</strong>
          <div>${levels[s.level]} · ${s.streak} in a row</div>
          <progress aria-label="${name} streak toward goal" max="${target}" value="${Math.min(target,s.streak)}"></progress>
          <small>${s.total ? s.right+' correct of '+s.total+' checked' : 'No checked answers'} · ${s.streak>=target?'Goal met':target-s.streak+' to goal'}</small></section>`
      }).join('')
      const entries = history.slice().reverse().map(e =>
        `<li>${esc(skills[e.skill] || 'Choice recognition')} · ${e.reason ? esc(e.reason)+' (no credit)' : e.ok?'Correct':'Miss'}
        <small>${esc(e.source)} · ${esc(new Date(e.at).toLocaleString())}</small></li>`).join('')
      render(button('back','← Vocabulary skills')+`
        <div class="kicker">${levels[level]} · Goal ${levels[config.goal]}</div>
        <h2><span lang="ja">${esc(word[0])}</span> · ${esc(word[1])}</h2>
        ${word.length>2?'<p>Other meanings · '+esc(word.slice(2).join(' · '))+'</p>':''}
        <div class="grid">${cards}</div>
        <p>Overall level follows the lowest skill. Reading uses a written prompt, listening uses audio alone, and production requires typing Japanese from a meaning. Choices are listed separately.</p>
        <form id="skills-frame"><label class="field">Context sentence
          <small>Use ___ once for the missing word. Include enough clues to identify its meaning. Saved on this device.</small>
          <input type="text" required maxlength="300" value="${esc(contextFor(data.abilities || {},word) || '')}" placeholder="___ がにゃあと鳴きました。"></label>
          <button class="secondary">Save sentence</button></form>
        <p role="status"></p><hr><h2>Evidence · ${history.length}</h2>
        ${entries?'<ol>'+entries+'</ol>':'<p>No skill checks yet.</p>'}`)
      get('#skills-frame').onsubmit = event => {
        event.preventDefault()
        const frame = get('input').value.trim()
        if (frame.split('___').length !== 2 || frame.includes('____') || !frame.replace('___','').trim() || frame.includes(word[0])) {
          get('[role=status]').textContent = 'Replace the Japanese answer with one blank (___) and include a clue.'
          return
        }
        commit({frames:{...data.abilities?.frames,[key]:frame}},() => {
          get('[role=status]').textContent = 'Sentence saved.'
        })
      }
    }

    function start(skill) {
      queue = rows.filter(r => skill !== 'context' || contextFor(data.abilities || {},r.word))
      // Keep ties unpredictable even when the learner knows the list order.
      for (let i = queue.length-1; i > 0; i--) {
        const j = Math.floor(Math.random()*(i+1))
        const tmp = queue[i]
        queue[i] = queue[j]
        queue[j] = tmp
      }
      queue.sort((a,b) => a.scores[skill].streak-b.scores[skill].streak)
      question(skill)
    }

    function question(skill) {
      const {word, key} = queue.shift()
      current = skill
      played = false
      const prompt = {
        listening:button('play','Play Japanese','primary')+'<p role="status">Listen to the whole prompt before answering.</p>',
        reading:`<p class="question" lang="ja">${esc(word[0])}</p>`,
        production:`<p class="question">${esc(word[1])}</p>`,
        context:`<p class="question" lang="ja">${esc(contextFor(data.abilities || {},word) || '')}</p>`
      }
      const english = skill === 'reading' || skill === 'listening'
      render(`${button('back','End round')}<div class="kicker">${queue.length+1} remaining</div>
        <h2>${skills[skill]}</h2>${prompt[skill]}
        <form><label class="field">${english?'Type the English meaning':skill==='production'?'Type Japanese from memory':'Type the missing Japanese word'}
        <input type="text" required lang="${english?'en':'ja'}" autocomplete="off" autocorrect="off" spellcheck="false" autocapitalize="none"></label>
        <div class="actions"><button class="primary">Check answer</button>${button('skip','Skip')}</div></form>`)
      function submit(input) {
        if (busy) return
        stop()
        const grade = gradeCheck(word,rows.map(r => r.word),skill,input,played)
        const event = {key, skill, at:Date.now(), verified:grade.verified, verdict:grade.verdict,
          ok:grade.verified ? grade.verdict === 'correct' : null, played, skipped:grade.verdict==='skipped'}
        commit({events:[...(data.abilities?.events || []),event]},() => {
          const result = profile(data,log).describe(word).scores[skill]
          render(`<div class="kicker">${skills[skill]} · ${levels[result.level]}</div>
            <h2 class="${grade.verified ? (event.ok?'good':'bad') : ''}">${grade.message}</h2>
            <p class="question"><span lang="ja">${esc(word[0])}</span> · ${esc(word[1])}</p>
            ${input.trim()?'<p>Your answer · '+esc(input)+'</p>':''}
            <p>${grade.verified?'':'No credit. '}${result.streak} in a row · ${result.right}/${result.total} checked correctly</p>
            <div class="actions">${queue.length?button('next','Next word','primary'):''}${button('back','See progress',queue.length?'secondary':'primary')}</div>`)
        })
      }
      get('form').onsubmit = event => {event.preventDefault(); submit(get('input').value)}
      get('[data-skill-action="skip"]').onclick = () => submit('')
      if (skill === 'listening') get('[data-skill-action="play"]').onclick = () => {
        stop()
        stop = playPrompt(word[0], message => {get('[role=status]').textContent = message}, () => {
          played = true
          get('input').focus()
        })
      }
      else get('input').focus()
    }

    dialog.onclick = event => {
      const action = event.target.closest('[data-skill-action]')?.dataset.skillAction
      if (!action || busy) return
      const [name,arg] = action.split('/')
      if (name === 'close') dialog.close()
      if (name === 'back') overview()
      if (name === 'word') detail(Number(arg))
      if (name === 'start') start(arg)
      if (name === 'next') question(current)
    }
    dialog.onclose = () => {stop(); dialog.remove()}
    document.body.append(dialog)
    dialog.showModal()
    overview()
    return dialog
  }

  // A request to speak can fail silently. Count playback only on completion.
  function playPrompt(text, status, done) {
    stopAudio()
    let clip, speech, active = true
    status('Playing Japanese…')
    function finish() {
      if (!active) return
      active = false
      status('Ready. Replay if needed.')
      done()
    }
    function unavailable() {
      if (active) status('Audio unavailable. Try a local Japanese voice or skip this word.')
    }
    function local() {
      if (!active || speech) return
      const voice = window.speechSynthesis?.getVoices().find(v => v.localService && /^ja[-_]/i.test(v.lang))
      if (!voice) return unavailable()
      speech = new SpeechSynthesisUtterance(text === 'Tシャツ' ? 'ティーシャツ' : text)
      speech.voice = voice
      speech.lang = 'ja-JP'
      speech.onend = finish
      speech.onerror = unavailable
      window.speechSynthesis.speak(speech)
    }
    try {
      const file = nativeReadings.get(text)
      const path = file && (window.LessonSpeech ? window.LessonSpeech.clip(file) : 'audio/'+file+'.mp3')
      if (path) {
        clip = new Audio()
        clip.onended = finish
        clip.onerror = local
        clip.src = path
        clip.play().catch(local)
      } else local()
    } catch {
      unavailable()
    }
    return () => {
      active = false
      clip?.pause()
      if (speech) window.speechSynthesis.cancel()
    }
  }

  window.Abilities = {open}
})()
