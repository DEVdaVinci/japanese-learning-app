// Offline grading rules for practice. Supply accepted variants as separate answers.
;(function () {
  'use strict'

  const day = 86400000
  const kana = /^[\p{Script=Hiragana}\p{Script=Katakana}ー・\s]+$/u

  function normalize(value, skill) {
    // Fold keyboard width only. General compatibility folding also equates e.g. ① and 1.
    let text = value.replace(/[！-～｡-ﾟ]+/gu, part => part.normalize('NFKC'))
      .normalize('NFC').trim().replace(/\s+/gu, ' ').toLowerCase().replaceAll('’', "'")
    if (skill === 'sayEn' || skill === 'sayJa' || skill === 'speaking') {
      // A question mark can change a statement into a question.
      text = text.replace(/[。.!]+$/, '').trim()
      if (skill === 'sayJa' || /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u.test(text)) {
        const japanese = '[\\p{Script=Hiragana}\\p{Script=Katakana}\\p{Script=Han}ー]'
        text = text.replace(new RegExp('(?<=' + japanese + ') +(?=' + japanese + ')', 'gu'), '')
      }
    }
    return text
  }

  // One code point inserted, deleted, substituted or swapped with its neighbor.
  // This is a feedback hint only, including for small kana and voicing mistakes.
  function nearby(value, answer) {
    const a = Array.from(value)
    const b = Array.from(answer)
    if (Math.abs(a.length - b.length) > 1) return false
    let i = 0
    while (i < a.length && a[i] === b[i]) i++
    if (a.length > b.length) return a.slice(i + 1).join('') === b.slice(i).join('')
    if (b.length > a.length) return a.slice(i).join('') === b.slice(i + 1).join('')
    if (a.slice(i + 1).join('') === b.slice(i + 1).join('')) return true
    return a[i] === b[i + 1] && a[i + 1] === b[i] &&
      a.slice(i + 2).join('') === b.slice(i + 2).join('')
  }

  function check(spec, input) {
    if (input == null || (typeof input === 'string' && !input.trim())) {
      return {verdict:'skipped', close:false, reason:'Answer skipped.'}
    }
    const unknown = {verdict:'unverified', close:false, reason:'Check this answer against the model.'}
    if (typeof input !== 'string' || !Array.isArray(spec?.answers)) return unknown
    const {skill, script} = spec
    const value = normalize(input, skill)
    let answers = spec.answers.filter(answer => typeof answer === 'string')
      .map(answer => normalize(answer, skill)).filter(Boolean)
    if (!answers.length) return unknown

    // Resumed queues can carry just the primary keyboard reading and no complete flag.
    // Choice questions already arrive with a complete answer list.
    const savedReading = skill === 'kana reading' && spec.complete !== true &&
      answers.length === 1 && /^[a-z]+$/.test(answers[0])
    if (savedReading) answers = window.Kana?.keyboardReadings?.(answers[0]) || answers

    const match = answers.includes(value)
    const close = !match && !!value && answers.some(answer => nearby(value, answer))
    if (script === 'hiragana' && !/^[\p{Script=Hiragana}ー・\s]+$/u.test(value)) {
      return {verdict:'incorrect', close, reason:'Use hiragana.'}
    }
    if (script === 'katakana' && !/^[\p{Script=Katakana}ー・\s]+$/u.test(value)) {
      return {verdict:'incorrect', close, reason:'Use katakana.'}
    }
    if (script === 'kana' && !kana.test(value)) {
      return {verdict:'incorrect', close, reason:'Use kana.'}
    }
    if (match) return {verdict:'correct', close:false, reason:'Accepted answer.'}
    if (spec.complete !== true && !savedReading) return unknown
    return {verdict:'incorrect', close, reason:close ? 'Check the spelling.' : 'Answer does not match.'}
  }

  // One item's past attempts, excluding the current attempt. Times are epoch ms,
  // response durations are ms, and intervals are days. A saved interval allows
  // callers to retain just the latest graded event for each skill.
  function review(history = [], attempt = {}, settings = {}) {
    const positive = (value, fallback) => Number.isFinite(value) && value > 0 ? value : fallback
    const min = positive(settings.minDays, 1)
    const max = Math.max(min, positive(settings.maxDays, 60))
    const growth = Math.max(1, positive(settings.growth, 2))
    const slow = positive(settings.slowMs, Infinity)
    const at = Number.isFinite(attempt.at) ? attempt.at : Date.now()
    const events = history.filter(event => event && Number.isFinite(event.at) && event.at <= at &&
      (!attempt.skill || !event.skill || event.skill === attempt.skill))
      .sort((a, b) => a.at - b.at)

    function schedule(time, days, rationale) {
      const interval = Math.min(max, Math.max(min, Math.round(days)))
      return {due:time + interval * day, interval, rationale}
    }

    function advance(previous, event) {
      const verdict = event.verdict ?? (event.ok === true ? 'correct' : event.ok === false ? 'incorrect' : null)
      function soon(rationale) {
        const result = schedule(event.at, min, rationale)
        return previous?.due > event.at && previous.due < result.due
          ? {...previous, rationale} : result
      }
      if (!['correct', 'incorrect', 'skipped'].includes(verdict) || event.selfChecked) {
        if (!previous) return {due:null, interval:0, rationale:'Waiting for a checked answer.'}
        return {...previous, rationale:'Kept the previous date pending a checked answer.'}
      }
      if (verdict === 'skipped') return soon('Skipped. Try again at the shortest interval.')
      if (verdict === 'incorrect') {
        return soon(event.close ? 'Near miss. Check the spelling again soon.' : 'Missed. Practise again soon.')
      }
      if (event.assisted) return soon('Check again without help.')
      if (event.effort === 'Hard' || event.ms > slow) return soon('Difficult recall. Check again soon.')
      if (!previous?.interval) return schedule(event.at, min, 'First recall. Check after a delay.')
      if ((event.startedAt ?? event.at) < previous.due) {
        return {...previous, rationale:'Early practice. Kept the scheduled check date.'}
      }
      const easy = event.effort === 'Easy'
      const factor = easy ? growth * 1.5 : growth
      return schedule(event.at, previous.interval * factor,
        easy ? 'Easy recall after a delay.' : 'Recalled after the scheduled delay.')
    }

    let previous = null
    for (const event of events) {
      if (event.selfChecked || event.verdict === 'unverified') continue
      const early = previous && (event.startedAt ?? event.at) < previous.due
      if (event.assisted || early) {
        previous = advance(previous, event)
      } else if (Number.isFinite(event.interval) && event.interval > 0) {
        // A changed limit applies to the next interval, not the previous deadline.
        previous = {interval:event.interval, due:Number.isFinite(event.due) ? event.due : event.at + event.interval * day}
      } else {
        previous = advance(previous, event)
      }
    }
    return advance(previous, {...attempt, at})
  }

  window.StrictGrade = Object.freeze({check, review})
})()
