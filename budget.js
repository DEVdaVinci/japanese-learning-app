// Daily study planner. The host owns persistence and activity navigation.
window.Budget = (() => {
  'use strict'
  const limit = 1440
  const escape = value => String(value ?? '').replace(/[&<>"']/g, char =>
    ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[char])
  const minutes = (value, fallback = 0) =>
    Number.isFinite(value) ? Math.max(0, Math.min(limit, Math.round(value))) : fallback
  const sum = (items, field) => items.reduce((total, item) => total + item[field], 0)
  const priorities = ['Low', 'Normal', 'High']
  const modes = ['Guided', 'Manual']

  function today() {
    const date = new Date()
    return [date.getFullYear(), date.getMonth() + 1, date.getDate()].join('-')
  }

  function readPlan(data, activities) {
    const saved = data.budgetPlan || {}
    const day = today()
    const rules = Array.isArray(saved.rules) ? saved.rules : []
    const daily = saved.day === day && Array.isArray(saved.daily) ? saved.daily : []
    const manual = saved.mode === 'Manual'
    const rows = activities.map(activity => {
      const {id, title, reason, category} = activity
      const rule = rules.find(item => item?.id === id) || {}
      const entry = daily.find(item => item?.id === id) || {}
      const demand = minutes(activity.minutes)
      const min = minutes(rule.min)
      const max = Math.max(min, minutes(rule.max, limit))
      const priority = priorities.includes(rule.priority) ? rule.priority :
        category === 'review' ? 'High' : 'Normal'
      const pinned = rule.pinned === true
      const booked = minutes(entry.booked)
      const fixed = pinned ? minutes(rule.amount, demand) :
        minutes(entry.override, manual ? demand : null)
      return {id, title, reason, category, demand, min, max, priority, pinned, booked, fixed,
        firmMin: rule.firmMin === true, firmMax: rule.firmMax !== false}
    })
    // Keep reservations for activities that disappeared from the available list.
    const absent = daily.filter(entry => entry && !rows.some(row => row.id === entry.id))
    return {day, target: minutes(saved.target, minutes(data.prefs?.budget, 30)), manual, rows, absent}
  }

  function allocate(plan) {
    const {rows, target, absent} = plan
    const previous = absent.reduce((total, entry) => total + minutes(entry.booked), 0)
    let available = target - previous
    for (const row of rows) {
      const floor = row.firmMin ? row.min : 0
      const ceiling = row.firmMax ? row.max : limit
      row.amount = Math.max(row.booked, floor, Math.min(ceiling, row.fixed ?? 0))
      available -= row.amount
    }

    // Give each priority group an equal share per activity before the next
    // group. Flexible maximums yield only when other work has been covered.
    const adaptive = rows.filter(row => row.fixed === null)
    const stages = [
      row => row.min,
      row => Math.min(row.max, row.demand),
      row => row.firmMax ? 0 : row.demand
    ]
    for (const goal of stages) {
      for (const priority of [...priorities].reverse()) {
        const group = adaptive.filter(row => row.priority === priority)
        let distributed = true
        while (available > 0 && distributed) {
          distributed = false
          for (const row of group) {
            if (available && row.amount < goal(row)) {
              row.amount++
              available--
              distributed = true
            }
          }
        }
      }
    }
    const booked = previous + sum(rows, 'booked')
    return {previous, booked, remaining: target - booked, available,
      planned: sum(rows, 'amount') - sum(rows, 'booked')}
  }

  function explain(row, manual) {
    const notes = []
    if (row.pinned) notes.push('Pinned across days.')
    else if (manual) notes.push('Manual allocation.')
    else if (row.fixed !== null) notes.push('Your choice for today.')
    else notes.push(row.priority + ' priority.')
    if (row.booked > row.max && row.firmMax) notes.push('Already reserved above the new maximum.')
    else if (row.amount > row.max) notes.push('Above the flexible maximum.')
    else if (row.amount < row.min) notes.push('Below the flexible minimum.')
    else if (row.amount === row.min && row.min > 0) notes.push('Minimum met.')
    if (row.amount < row.demand) {
      if (row.amount === row.max && row.firmMax) notes.push('At the firm maximum.')
      notes.push((row.demand - row.amount) + ' min of work deferred.')
    }
    return notes.join(' ')
  }

  function summary(plan, totals) {
    const {remaining, planned, available, previous} = totals
    const demand = sum(plan.rows, 'demand') + previous
    let advice = ''
    if (available < 0) {
      advice = `<div class="note"><strong class="bad">${-available} min over budget</strong>
        <p>Reduce a pinned or chosen amount, make a minimum flexible, or increase your daily time. You can still start a session.</p>
        ${plan.target - available <= limit ? `<button type="button" class="secondary" id="budget-fit">Set daily time to ${plan.target - available} min</button>` : ''}</div>`
    } else if (demand > plan.target && plan.rows.some(row => row.amount < row.demand)) {
      advice = '<p>More work than time today. Raise the priority of a deferred activity or choose its minutes directly.</p>'
    } else if (available > 0 && plan.rows.some(row => row.amount < row.demand)) {
      advice = '<p>To use spare time, raise a maximum or return a chosen amount to guided planning.</p>'
    }
    return `<div class="facts"><div>Daily time<b>${plan.target} min</b></div>
      <div>${remaining < 0 ? 'Over by' : 'Remaining'}<b>${Math.abs(remaining)} min</b></div>
      <div>Planned next<b>${planned} min</b></div>
      <div>Unassigned<b>${Math.max(0, available)} min</b></div></div>
      <progress aria-label="Daily time reserved" max="${Math.max(1, plan.target)}" value="${Math.min(plan.target, totals.booked)}"></progress>
      <p>${totals.booked} min reserved today.${previous ? ` Includes ${previous} min from earlier activities.` : ''}</p>${advice}`
  }

  function number(field, label, value) {
    return `<label>${label} <input type="number" required min="0" max="${limit}" step="1" name="${field}" value="${value}"></label>`
  }

  function select(field, label, options, current) {
    return `<label>${label}<select name="${field}">${options.map(option =>
      `<option${option === current ? ' selected' : ''}>${option}</option>`).join('')}</select></label>`
  }

  function check(field, label, value) {
    return `<label><input type="checkbox" name="${field}"${value ? ' checked' : ''}> ${label}</label>`
  }

  function session(row, manual) {
    const next = row.amount - row.booked
    return `<div class="line">
      <strong>${next} min next · ${row.amount} min total</strong>
      <button type="button" class="secondary" name="start" aria-label="Start ${escape(row.title)} for ${next} minutes" ${next ? '' : 'disabled'}>Start · ${next} min</button>
      </div><p class="small">${explain(row, manual)}</p>`
  }

  function view(data, activities) {
    const plan = readPlan(data, activities)
    const totals = allocate(plan)
    return `<h1>Daily study plan</h1>
      <form id="budget-editor">
        <section class="card">
          <div class="fields">${number('target', 'Daily minutes', plan.target)}
            ${select('budget-mode', 'Planning mode', modes, plan.manual ? 'Manual' : 'Guided')}</div>
          <p>Guided shares time by priority as work changes. Manual keeps your choices for today. Switching back to Guided clears today’s edits except pins.</p>
          <div id="budget-status" role="status">${summary(plan, totals)}</div>
          <details><summary>How minutes work</summary>
            <p>Firm limits hold even when the plan runs over. Flexible minimums come first, then suggested work up to each maximum. Flexible maximums can stretch to cover extra work.</p>
            <p>Edit a total to override today’s suggestion. Pin it to repeat daily. Starting reserves those minutes immediately. Adjust reserved minutes if you stop early. Reservations reset at local midnight.</p>
          </details>
        </section>
        ${plan.rows.length ? plan.rows.map((row, index) => `
          <section class="card" aria-labelledby="budget-title-${index}" data-budget-row>
            <div class="kicker">${escape(row.category)} · ${row.demand} min suggested</div>
            <h2 id="budget-title-${index}">${escape(row.title)}</h2>
            <p>${escape(row.reason)}</p>
            <div class="note" data-budget-session>${session(row, plan.manual)}</div>
            <div class="fields">
              ${number('amount', 'Today’s total', row.amount)}
              ${check('pin', 'Pin daily', row.pinned)}
              <button type="button" name="auto" class="secondary" ${plan.manual || row.fixed === null ? 'hidden' : ''}>Use suggestion</button>
            </div>
            <details><summary>Limits, priority &amp; reserved time</summary>
              <div class="fields">${number('min', 'Minimum', row.min)}${check('firmMin', 'Firm minimum', row.firmMin)}</div>
              <div class="fields">${number('max', 'Maximum', row.max)}${check('firmMax', 'Firm maximum', row.firmMax)}</div>
              <div class="fields">${select('priority', 'Priority', priorities, row.priority)}
              ${number('booked', 'Reserved today', row.booked)}</div>
            </details>
          </section>`).join('') : '<p>No activities available today.</p>'}
        <p role="alert" class="bad" id="budget-error"></p>
      </form>`
  }

  function persist(data, plan, save) {
    const ids = new Set(plan.rows.map(row => row.id))
    const old = data.budgetPlan?.rules
    const rules = Array.isArray(old) ? old.filter(rule => rule && !ids.has(rule.id)) : []
    const daily = [...plan.absent]
    for (const row of plan.rows) {
      const {id, min, max, firmMin, firmMax, priority, pinned, booked} = row
      rules.push({id, min, max, firmMin, firmMax, priority, pinned, amount: pinned ? row.amount : null})
      daily.push({id, booked, override: pinned ? null : row.fixed})
    }
    data.budgetPlan = {target: plan.target, mode: plan.manual ? 'Manual' : 'Guided',
      day: plan.day, rules, daily}
    save()
  }

  function bind(data, activities, save, launch) {
    const form = document.getElementById('budget-editor')
    if (!form) return
    const plan = readPlan(data, activities)
    const cards = [...form.querySelectorAll('[data-budget-row]')]
    const field = (parent, name) => parent.querySelector('[name="' + name + '"]')
    const error = form.querySelector('#budget-error')
    const target = field(form, 'target')
    const mode = field(form, 'budget-mode')

    function update(changed = true) {
      const totals = allocate(plan)
      const status = form.querySelector('#budget-status')
      status.innerHTML = summary(plan, totals)
      const fit = status.querySelector('#budget-fit')
      if (fit) fit.onclick = () => {
        target.value = plan.target - totals.available
        target.onchange()
        target.focus()
      }
      cards.forEach((card, index) => {
        const row = plan.rows[index]
        field(card, 'amount').value = row.amount
        field(card, 'booked').value = row.booked
        const auto = field(card, 'auto')
        auto.hidden = plan.manual || row.fixed === null
        auto.onclick = () => {
          if (!valid()) return
          row.fixed = null
          row.pinned = false
          field(card, 'pin').checked = false
          update()
          field(card, 'amount').focus()
        }
        const panel = card.querySelector('[data-budget-session]')
        const start = field(panel, 'start')
        const next = row.amount - row.booked
        start.disabled = !next
        start.textContent = `Start · ${next} min`
        start.setAttribute('aria-label', `Start ${row.title} for ${next} minutes`)
        panel.querySelector('strong').textContent = `${next} min next · ${row.amount} min total`
        panel.querySelector('p').textContent = explain(row, plan.manual)
        start.onclick = () => {
          if (!valid()) return
          const duration = row.amount - row.booked
          if (duration <= 0) return
          row.booked = row.amount
          start.disabled = true
          update()
          launch(row.id, duration)
        }
      })
      if (changed) persist(data, plan, save)
    }

    function valid() {
      error.textContent = ''
      if (today() !== plan.day) {
        error.textContent = 'A new day has started. Reopen the planner to refresh today’s time.'
        return false
      }
      for (const card of cards) {
        const min = field(card, 'min')
        const max = field(card, 'max')
        min.setCustomValidity(+min.value > +max.value ? 'Minimum must be at most the maximum.' : '')
      }
      const invalid = form.querySelector(':invalid')
      if (!invalid) return true
      const details = invalid.closest('details')
      if (details) details.open = true
      error.textContent = invalid.validationMessage
      invalid.reportValidity()
      return false
    }

    form.onsubmit = event => event.preventDefault()
    function edit(control) {
      if (!valid()) return
      const requested = control.value
      plan.target = +target.value
      const manual = mode.value === 'Manual'
      cards.forEach((card, index) => {
        const row = plan.rows[index]
        const amount = field(card, 'amount')
        const pin = field(card, 'pin')
        row.min = +field(card, 'min').value
        row.max = +field(card, 'max').value
        row.firmMin = field(card, 'firmMin').checked
        row.firmMax = field(card, 'firmMax').checked
        row.priority = field(card, 'priority').value
        row.booked = +field(card, 'booked').value
        if (manual !== plan.manual || pin.checked !== row.pinned || +amount.value !== row.amount || control === amount) {
          row.fixed = manual || pin.checked || control === amount ? +amount.value : null
        }
        row.pinned = pin.checked
      })
      plan.manual = manual
      update()
      if (control.name === 'amount' && control.value !== requested) {
        error.textContent = 'Adjusted to respect firm limits and time already reserved.'
      }
    }
    update(false)
    target.onchange = () => edit(target)
    mode.onchange = () => edit(mode)
    for (const card of cards) {
      for (const control of card.querySelectorAll('input,select')) {
        control.onchange = () => edit(control)
      }
    }
  }

  return Object.freeze({view, bind})
})()
