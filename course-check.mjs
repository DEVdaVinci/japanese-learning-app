import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

// Load the same browser scripts in isolation, without a DOM or a network.
const browser = vm.createContext({ window: {} })
for (const file of ['course.js', 'grading.js']) {
  const source = readFileSync(new URL(file, import.meta.url), 'utf8')
  vm.runInContext(source, browser, { filename: file })
}
const { Course, StrictGrade } = browser.window
const expected = {
  greetings: 3, numbers: 3, 'lesson-1': 3, 'lesson-2': 7, 'lesson-3': 8, kanji: 15,
  'extension-1': 2, 'extension-2': 2, 'extension-3': 2,
  'advanced-1': 2, 'advanced-2': 2, 'advanced-3': 2
}
assert.deepEqual(Array.from(Course, pack => pack.id), Object.keys(expected), 'Check course order and IDs')
const skills = ['reading', 'writing', 'listening', 'speaking', 'grammar', 'practice']
const japanese = /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u
const audio = new Set()
const targets = []
let count = 0

function checkText(value, description) {
  assert.equal(typeof value, 'string', description)
  assert(value.trim() && value.trim() === value, description)
  assert(!/[\u0000-\u001f\ufffd]/u.test(value), description)
}

for (const pack of Course) {
  checkText(pack.title, pack.id)
  assert.equal(pack.units.length, expected[pack.id], pack.id)
  for (const [index, unit] of pack.units.entries()) {
    const label = pack.id + '/' + index
    for (const key of ['title', 'explain', 'example', 'meaning']) {
      checkText(unit[key], label + ' ' + key)
    }
    assert(japanese.test(unit.example), label)
    if (pack.id.startsWith('lesson-')) {
      const target = pack.id.at(-1) + '.' + (index + 1)
      assert(unit.title.startsWith(target + ' '), label)
      targets.push(target)
    }
    const prompts = new Set()
    const covered = new Set()
    for (const [i, q] of unit.questions.entries()) {
      const key = label + '/' + i
      count++
      checkText(q.prompt, key)
      checkText(q.feedback, key)
      assert(!prompts.has(q.prompt), key + ' duplicate prompt')
      prompts.add(q.prompt)
      assert(skills.includes(q.skill), key + ' unknown skill')
      covered.add(q.skill)
      assert(Array.isArray(q.answers) && q.answers.length, key + ' missing model')
      for (const answer of q.answers) {
        checkText(answer, key)
        const spec = { ...q, complete: Boolean(q.complete || q.choices) }
        assert.equal(StrictGrade.check(spec, answer).verdict, 'correct', key + ' rejected model')
      }
      if (q.skill === 'listening') {
        checkText(q.audio, key)
        assert(japanese.test(q.audio) && !/[A-Za-z0-9]/.test(q.audio), key + ' speech text')
        assert(!audio.has(q.audio), key + ' repeated recording script')
        audio.add(q.audio)
      } else {
        assert.equal(q.audio, undefined, key)
      }
      if (q.skill === 'speaking') {
        assert(japanese.test(q.answers[0]) && !q.complete && !q.choices, key + ' spoken model')
      }
      if (q.choices) {
        assert(q.choices.length >= 3, key)
        for (const choice of q.choices) checkText(choice, key)
        assert.equal(new Set(q.choices).size, q.choices.length, key + ' duplicate option')
        const correct = q.choices.filter(choice =>
          StrictGrade.check({ ...q, complete: true }, choice).verdict === 'correct')
        assert.equal(correct.length, 1, key + ' ambiguous answer key')
        assert(q.answers.includes(correct[0]), key)
      }
    }
    for (const skill of skills) assert(covered.has(skill), label + ' missing ' + skill)
    assert(unit.questions.some(q => /^Transfer · /.test(q.prompt)), label + ' transfer')
    assert(unit.questions.some(q => /^Delayed recall · /.test(q.prompt)), label + ' delayed variant')
  }
}

assert.equal(targets.length, 18)
const kanji = Course.find(pack => pack.id === 'kanji')
assert.equal(kanji.units.map(unit => unit.title[0]).join(''), '一二三四五六七八九十百千万円時')
for (const unit of kanji.units) {
  const glyph = unit.title[0]
  assert(unit.example.includes(glyph), unit.title)
  assert(unit.questions.some(q => q.skill === 'writing' && q.answers.includes(glyph)), unit.title)
}
console.log(Course.length + ' packs, ' + Course.flatMap(pack => pack.units).length + ' units, ' +
  count + ' prompts, ' + audio.size + ' listening scripts, 18 grammar targets and 15 kanji passed.')
