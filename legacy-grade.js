// Optional offline checking for new vocabulary sessions. Load after grading.js.
;(function () {
  'use strict'

  function setting(prefs) {
    return `<label class="choice"><input type="checkbox" data-pref="strictLegacy" ${prefs?.strictLegacy === true ? 'checked' : ''}>
      <span>Strict vocabulary checks<small>Use the English labels from your list and match kana exactly.
      Unclear answers stay ungraded. Applies to new lessons and reviews outside experiments.</small></span></label>`
  }

  // Pin once at start. A scheduled review can also be an experiment outcome.
  function eligible(prefs, words, trial, sessions = []) {
    if (prefs?.strictLegacy !== true || trial) return false
    const keys = new Set(words.map(wordKey))
    return !sessions.some(session => session.trial?.items?.some(item => keys.has(item.key)))
  }

  function enabled(run) {
    return run?.strictLegacy === 1 && !run.trial
  }

  const englishPrompt = 'Type a full English label from the card. Use a specific label if two words share a shorter one.'
  const kanaPrompt = 'Match the spelling on the card, including small kana and long vowels.'

  // Give the learner a concrete recall target instead of asking for an
  // arbitrary translation. Listed alternatives still count in full.
  function meaningPrompt(word) {
    const count = word[1].trim().split(/\s+/u).length
    const hint = count === 1 ? 'one word' : `${count} words`
    return `Recall the main English label (${hint}) or a listed alternative. Unfamiliar wording may stay ungraded.`
  }

  function result(verdict, reason, close = false) {
    const verified = verdict === 'correct' || verdict === 'incorrect'
    return {verdict, verified, ok:verified ? verdict === 'correct' : null, reason, close}
  }

  const unclear = reason => result('unverified', reason)
  const miss = reason => result('incorrect', reason)
  const shared = () => unclear('More than one word fits. Compare the full labels.')
  const spelling = word => word[0] === 'Tシャツ' ? ['Tシャツ', 'ティーシャツ'] : [word[0]]

  // Always use the same normalization as the other offline checks, including
  // when looking for collisions between imported labels or keyboard widths.
  function compare(skill, answers, input, complete = true) {
    return window.StrictGrade.check({skill, answers, complete}, input)
  }
  const matches = (answers, input) => compare('en', answers, input).verdict === 'correct'

  function kana(word, input) {
    const grade = compare('kana', spelling(word), input)
    return result(grade.verdict, grade.reason, grade.close)
  }

  function english(word, pool, input, rejects) {
    // A gloss list is open-ended. A competing label or an explicit rejection
    // is evidence of a miss. A typo hint alone never establishes that.
    const grade = compare('en', word.slice(1), input, false)
    const other = pool.some(candidate => candidate !== word && matches(candidate.slice(1), input))
    const rejected = rejects?.length && matches(rejects, input)
    if (grade.verdict === 'correct' && rejected) return unclear('The list gives conflicting rules for this label.')
    if (grade.verdict === 'correct' && other) return shared()
    if (grade.verdict === 'unverified') {
      if (rejected) return miss('Check the distinction on the card.')
      if (other) return miss('That label belongs to a different word.')
      return unclear('This wording is outside the list. Compare it with the English label.')
    }
    return result(grade.verdict, grade.reason, grade.close)
  }

  // Only offer distinct primary labels. An alias of the answer must never
  // appear as a distractor. Provide shuffled candidate IDs, excluding id.
  function distractors(words, id, candidates) {
    const options = []
    for (const other of candidates) {
      const label = words[other][1]
      if (matches(words[id].slice(1), label) || options.some(i => matches([words[i][1]], label))) continue
      options.push(other)
      if (options.length === 3) break
    }
    return options
  }

  function check(words, id, kind, input, choices = [], rejects = []) {
    const word = words[id]
    const meaning = kind === 'meaning' || kind === 'en' || kind === 'choice'
    if (typeof input !== 'string') return unclear('Check the answer against the model.')
    if (!input.trim()) return result('skipped', 'Answer skipped.')
    if (meaning) {
      if (words.some((other, i) => i !== id && matches(spelling(other), word[0]))) return shared()
      if (kind !== 'choice') return english(word, words, input, rejects)
      // Recognition tests a displayed option, never an arbitrary typed alias.
      const labels = choices.map(i => words[i][1])
      if (!choices.includes(id) || choices.length < 2 ||
          choices.some(i => i !== id && matches(word.slice(1), words[i][1])) ||
          labels.filter(label => matches([label], input)).length !== 1) return shared()
      return matches([word[1]], input) ? result('correct', 'Correct choice.') : miss('Check the selected meaning.')
    }
    if (!['kana','ink','spelling','retry','review'].includes(kind)) return unclear('Compare this response with the model.')
    if (words.some((other, i) => i !== id && matches(other.slice(1), word[1]))) return shared()
    return kana(word, input)
  }

  // Return null only to delegate an unsupported mode or a self-rating.
  // An ungraded strict response is an object with ok:null, never a fallback.
  function practice(run, id, mode, answer, selfRating, rejects) {
    if (!enabled(run) || selfRating != null || !['en','kana','ink'].includes(mode)) return null
    return check(run.words, id, mode, answer, [], rejects)
  }

  // Rebuild has no visible target order. Reserve exact pairs first, then use
  // the Japanese half to attach diagnostic feedback to the right card.
  function rebuild(words, items, rows, rejects = {}) {
    const remaining = new Set(items)
    const results = rows.map(([ja, en], i) => ({ja, en, target:items[i]}))
    function assign(row, id, grade) {
      remaining.delete(id)
      Object.assign(row, grade, {id})
      if (grade.ok) row.matched = id
    }
    const candidates = results.map(row => items.filter(i => kana(words[i], row.ja).ok))
    for (const [i, row] of results.entries()) {
      const pairs = candidates[i].filter(id => matches(words[id].slice(1), row.en))
      if (pairs.length !== 1) continue
      const id = pairs[0]
      const grade = english(words[id], words, row.en, rejects[id])
      if (grade.ok && remaining.has(id)) assign(row, id, grade)
    }
    for (const [i, row] of results.entries()) {
      if (row.ok) continue
      const ids = candidates[i].filter(id => remaining.has(id))
      if (ids.length === 1) {
        const id = ids[0]
        assign(row, id, english(words[id], words, row.en, rejects[id]))
      }
    }
    for (const [i, row] of results.entries()) {
      if (row.id !== undefined) continue
      const id = remaining.values().next().value
      let grade = kana(words[id], row.ja)
      if (candidates[i].length > 1) grade = shared()
      else if (candidates[i].length) grade = miss('Use each pair only once.')
      assign(row, id, grade)
    }
    return results
  }

  function summary(results) {
    const scored = results.filter(row => row.ok != null)
    return {right:scored.filter(row => row.ok).length, n:scored.length, ungraded:results.length - scored.length}
  }

  // A reveal or retry is a separate contact. It cannot revise the first mark.
  function correction(row, word) {
    const expected = word.slice(1).map(escapeText).join(' · ')
    const heading = row.ok === null ? 'Ungraded' : row.ok ? 'Correct' : 'Check your answer'
    return `<section class="note" role="status"><h2>${heading}</h2>
      <p>${escapeText(row.reason)}</p><p>Model · <b lang="ja">${escapeText(word[0])}</b> ·
      <span lang="en">${expected}</span></p></section>`
  }

  window.LegacyGrade = Object.freeze({
    setting, eligible, enabled, englishPrompt, meaningPrompt, kanaPrompt, practice, check,
    distractors, rebuild, summary, correction
  })
})()
