import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'

const browser = vm.createContext({window:{}, escapeText:String})
for (const file of ['course.js', 'course-audio.js', 'grading.js', 'placement.js', 'practical.js']) {
  vm.runInContext(readFileSync(new URL(file, import.meta.url), 'utf8'), browser, {filename:file})
}
const {Course, CourseAudio, StrictGrade, Placement, FieldTasks} = browser.window
assert.deepEqual(Array.from(FieldTasks, p => p.id), ['field-1', 'field-2', 'field-3'])
const bank = []
const prompts = new Set(Course.flatMap(p => p.units.flatMap(u => u.questions.map(q => q.prompt))))
const clips = new Set()
const listening = new Set(Course.flatMap(p => p.units.flatMap(u => u.questions.map(q => q.audio))))
// Independent answer sheet in lesson order. Each row is first use, then follow-up.
const keys = [
  ['まおさんはボランティアです。', 'ゆいさんはせんせいです。'],
  ['か', 'ですか'],
  ['1', '2'],
  ['これ', 'どれ'],
  ['1', '3'],
  ['あそこ', 'ここ'],
  ['これはだれのですか。', 'れんさんのです。'],
  ['も', 'も'],
  ['これはうりものじゃないです。', 'これはかわじゃないです。'],
  ['よ', 'ね'],
  ['うります', 'もってきます'],
  ['Set out chairs every week', 'あしたホールをつかいます。'],
  ['でを', 'にで'],
  ['630', '1630'],
  ['ませんか', 'きませんか'],
  ['Rarely watches', 'ときどき'],
  ['あしたかいじょうでおんがくをながします。', 'きょうへやでえいがをみます。'],
  ['は', 'らいしゅうは']
]

let offset = 0
for (const [index, pack] of FieldTasks.entries()) {
  const lesson = Course.find(p => p.id === 'lesson-' + (index + 1))
  assert.equal(pack.units.length, 1)
  assert(!Course.some(p => p.id === pack.id))
  const [unit] = pack.units
  for (const field of [pack.title, unit.title, unit.explain, unit.example, unit.meaning]) assert(field.trim())
  const count = lesson.units.length
  assert.equal(unit.questions.length, 2 * count)
  for (const [i, q] of unit.questions.entries()) {
    const objective = lesson.units[i % count].title.split(' ')[0]
    const prefix = i < count ? 'Transfer' : 'Delayed recall'
    assert.equal(q.objective, objective)
    assert(q.prompt.startsWith(prefix + ' · ' + objective + ' · '), q.prompt)
    assert(!prompts.has(q.prompt))
    prompts.add(q.prompt)
    if (i >= count) {
      const first = unit.questions[i - count]
      assert.equal(first.skill, q.skill)
      assert.notEqual(q.prompt.split(' · ').at(-1), first.prompt.split(' · ').at(-1))
    }
    assert(q.feedback.trim() && q.complete && !q.assisted && !q.free)
    assert.equal(q.answers.length, 1)
    const answer = keys[offset + i % count][i < count ? 0 : 1]
    assert.equal(q.answers[0], answer, q.prompt)
    assert.equal(StrictGrade.check(q, answer).verdict, 'correct', q.prompt)
    assert.equal(StrictGrade.check(q, answer + 'x').verdict, 'incorrect', q.prompt)
    assert.equal(StrictGrade.check(q, '').verdict, 'skipped')
    if (q.skill === 'practice') {
      assert.equal(new Set(q.choices).size, 3)
      assert.equal(q.choices.length, 3)
      const accepted = q.choices.filter(c => StrictGrade.check(q, c).verdict === 'correct')
      assert.deepEqual(Array.from(accepted), [answer])
    } else {
      assert(!q.choices)
      if (q.skill === 'listening') {
        assert(!listening.has(q.audio), q.prompt)
        assert(!clips.has(q.audio), q.prompt)
        clips.add(q.audio)
        const file = CourseAudio[q.audio]
        assert(file?.startsWith('audio/lesson/'), q.audio)
        assert(readFileSync(new URL(file, import.meta.url)).length, file)
        assert(!q.prompt.includes(q.audio))
        assert(/^\d+$/.test(answer))
      } else {
        assert.equal(q.skill, 'writing')
        assert(/^[\p{Script=Hiragana}]+$/u.test(answer))
      }
    }
    const key = pack.id + '/0'
    bank.push({...q, key:key + '/' + i, unit:key, chapter:pack.id, section:unit.title})
  }
  offset += count
}

assert.equal(bank.length, 36)
assert.equal(clips.size, 6)
for (const mode of ['short', 'full']) {
  const initial = Placement.queue({}, bank, mode)
  assert(initial.length && initial.every(q => q.prompt.startsWith('Transfer · ')))
  const events = bank.filter(q => q.prompt.startsWith('Transfer · ')).map(q => ({key:q.key}))
  assert(Placement.queue({course:{events}}, bank, mode).every(q => !q.prompt.startsWith('Delayed')))
}
console.log('Practical checks passed for 18 objective pairs, six local clips and both placement modes.')
