// Device-local estimates from ordinary vocabulary entry.
;(() => {
  'use strict'

  const contexts = ['Unspecified', 'Quiet', 'On the move', 'Distracted', 'Tired']
  const methods = ['manual', 'photo', 'paste', 'file', 'mixed']
  const enabled = data => data.importOutcomes == null || data.importOutcomes.enabled === true
  const duration = value => Number.isFinite(value) && value >= 0 && value <= Number.MAX_SAFE_INTEGER

  // Rebuild from allowed fields, including when reading restored data.
  function clean(row) {
    if (!row || !methods.includes(row.method) || !['completed','abandoned'].includes(row.outcome) ||
        !duration(row.seconds) || !duration(row.correctionSeconds) || row.correctionSeconds > row.seconds ||
        !Number.isInteger(row.count) || row.count < 0 || row.count > 1000 ||
        (row.outcome === 'completed' && (row.count < 2 || row.count > 30))) return null
    return {
      method:row.method, outcome:row.outcome, count:row.count,
      seconds:row.seconds, correctionSeconds:row.correctionSeconds,
      context:contexts.includes(row.context) ? row.context : contexts[0]
    }
  }

  function history(data) {
    const rows = data.importOutcomes?.observations
    return Array.isArray(rows) ? rows.slice(-50).map(clean).filter(Boolean) : []
  }

  function add(data, observation) {
    if (!data || !enabled(data)) return false
    const row = clean(observation)
    if (!row) return false
    data.importOutcomes = {enabled:true, observations:[...history(data), row].slice(-50)}
    return true
  }

  function totals(rows, method) {
    const group = rows.filter(row => row.method === method)
    const saved = group.filter(row => row.outcome === 'completed')
    const sum = field => saved.reduce((total, row) => total + row[field], 0)
    const words = sum('count')
    return {
      closed:group.length - saved.length, saved:saved.length, words,
      perWord:words ? sum('seconds') / words : null,
      correction:words ? sum('correctionSeconds') / words : null
    }
  }

  function compare(manual, photo) {
    if (!manual.saved || !photo.saved) {
      const missing = !manual.saved && !photo.saved ? 'a manual list and a photo list' :
        manual.saved ? 'a photo list' : 'a manual list'
      return 'Save ' + missing + ' in this setting to compare time per word.'
    }
    const difference = +(photo.perWord - manual.perWord).toFixed(1)
    if (!difference) return 'Both methods took about the same time per saved word.'
    return 'Photo took ' + Math.abs(difference).toFixed(1) + ' s ' +
      (difference < 0 ? 'less' : 'more') + ' per saved word than manual entry.'
  }

  let current
  function open({data, save}) {
    if (current?.open) return current
    const dialog = document.createElement('dialog')
    current = dialog
    dialog.className = 'import-outcomes'
    dialog.setAttribute('aria-labelledby', 'entry-heading')
    dialog.innerHTML = `
      <style>
        .import-outcomes{width:min(94vw,600px);max-width:94vw;max-height:90vh;padding:0;
          border:1px solid var(--line);border-radius:16px;background:var(--paper);color:var(--ink)}
        .import-outcomes::backdrop{background:#102f30a8}
        .import-outcomes .line{position:sticky;top:0;z-index:1;background:var(--paper);
          padding:12px 16px;border-bottom:1px solid var(--line)}
        .import-outcomes h2{margin:0;font-size:24px}
        .import-outcomes section{padding:16px}
        .import-outcomes p{margin:8px 0}
        .import-outcomes [role=status]{background:var(--pale);color:var(--ink);padding:14px;border-radius:12px}
        .import-outcomes table{width:100%;font-variant-numeric:tabular-nums;border-collapse:collapse}
        .import-outcomes th,.import-outcomes td{padding:9px 3px;border-bottom:1px solid var(--line);text-align:right}
        .import-outcomes tbody th{text-align:left;font-weight:400}
        .import-outcomes caption{text-align:left;font-weight:600}
        .import-outcomes summary{cursor:pointer;padding:10px 0}
      </style>
      <div class="line">
        <h2 id="entry-heading">Photo vs manual</h2>
        <button class="secondary" autofocus>Close</button>
      </div>
      <section>
        <label>Study setting<select></select></label>
        <p role="status"></p>
        <table>
          <caption>Recent entry attempts</caption>
          <thead><tr><th scope="col">Method</th><th scope="col">Manual</th><th scope="col">Photo</th></tr></thead>
          <tbody></tbody>
        </table>
        <p class="small">Times use totals divided by words in saved lists. Paste, file and mixed entries are excluded.</p>
        <details>
          <summary>How timing works</summary>
          <p>Enter vocabulary as usual. Manual entry provides your baseline. Timing starts when you select a method or begin entry and ends when you press Save or close. Visible pauses count. Time with the app hidden, including some photo selection, is excluded.</p>
          <p>Correction time is part of the total. It estimates focus time in changed imported fields, including filling missing meanings. It can include reading or pauses and misses edits outside those fields.</p>
          <p>List difficulty, size and device speed can differ. Entry times cannot tell you about recognition accuracy or later recall. An app interruption may prevent recording a closed attempt.</p>
        </details>
        <label class="choice"><input type="checkbox">Record entry times</label>
        <p class="small">Last 50 attempts across all methods. Only method, result, word count, times and optional study setting are kept in app data and may travel in backups. Turning this off keeps previous results.</p>
        <button class="secondary" data-clear>Clear entry history</button>
        <p role="alert" class="bad"></p>
      </section>`

    const find = selector => dialog.querySelector(selector)
    const filter = find('select'), toggle = find('input'), clear = find('[data-clear]')
    for (const label of ['All settings', ...contexts]) filter.add(new Option(label, label))
    function draw() {
      const all = history(data)
      const rows = filter.selectedIndex ? all.filter(row => row.context === filter.value) : all
      const groups = ['manual','photo'].map(method => totals(rows, method))
      find('[role=status]').textContent = compare(...groups)
      const body = find('tbody')
      body.replaceChildren()
      function line(label, format) {
        const row = body.insertRow()
        const heading = document.createElement('th')
        heading.scope = 'row'
        heading.textContent = label
        row.append(heading)
        for (const group of groups) row.insertCell().textContent = format(group)
      }
      line('Saved lists', g => g.saved)
      line('Closed unsaved', g => g.closed)
      line('Words saved', g => g.words)
      line('Seconds per word', g => g.perWord?.toFixed(1) ?? '—')
      line('Of which correcting', g => g.correction?.toFixed(1) ?? '—')
      toggle.checked = enabled(data)
      clear.disabled = !all.length
    }
    async function change(observations) {
      const previous = data.importOutcomes
      const next = {enabled:toggle.checked, observations}
      data.importOutcomes = next
      toggle.disabled = clear.disabled = true
      find('[role=alert]').textContent = ''
      try { await save() }
      catch {
        if (data.importOutcomes === next) {
          if (previous === undefined) delete data.importOutcomes
          else data.importOutcomes = previous
        }
        find('[role=alert]').textContent = 'Could not save the change. Try again.'
      } finally {
        toggle.disabled = false
        draw()
      }
    }
    filter.onchange = draw
    toggle.onchange = () => change(history(data))
    clear.onclick = () => {
      if (confirm('Clear entry times for all methods and settings?')) change([])
    }
    find('button').onclick = () => dialog.close()
    dialog.onclose = () => {
      dialog.remove()
      if (current === dialog) current = null
    }
    draw()
    document.body.append(dialog)
    dialog.showModal()
    return dialog
  }

  window.ImportOutcomes = {open, add, enabled}
})()
