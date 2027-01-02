import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

// Exercise the shipping data and converter without starting the app or loading a profile.
const source = file => readFileSync(new URL(file, import.meta.url), 'utf8')
const browser = vm.createContext({ window: {} })
for (const file of ['course.js', 'kana.js', 'grading.js', 'course-fixes.js']) {
  vm.runInContext(source(file), browser, { filename: file })
}
const { Course, Kana, CourseFixes, StrictGrade } = browser.window
const html = source('index.html')
const normalize = html.match(/^const norm=[^\r\n]+/m)
const converter = html.match(/const romaTable\s*=[\s\S]+?function fromRomaji\([\s\S]+?\n\}/)
assert(normalize && converter, 'Locate the keyboard converter in index.html')
const convert = vm.runInContext(normalize[0] + '\n' + converter[0] + '\nfromRomaji', browser)

const ids = () => [...Course, ...Kana.charts].flatMap(pack => pack.units.flatMap((unit, section) =>
  unit.questions.map((q, index) => [pack.id, section, index, q.skill, q.audio])))
const original = JSON.stringify(ids())
CourseFixes(Course, Kana)
assert.equal(JSON.stringify(ids()), original, 'Review identities and recording cues must stay stable')
const first = JSON.stringify([Course, Kana.charts])
CourseFixes(Course, Kana)
assert.equal(JSON.stringify([Course, Kana.charts]), first, 'Fixes should be idempotent')

function check(q, input) {
  return StrictGrade.check({ ...q, complete: Boolean(q.complete || q.choices) }, input).verdict
}

function models(q) {
  assert(q.prompt.trim() && q.feedback.trim() && q.answers.length, q.prompt)
  for (const value of q.answers) {
    assert.equal(check(q, value), 'correct', q.prompt + ' · ' + value)
  }
  if (q.choices) {
    assert.equal(q.choices.filter(c => check(q, c) === 'correct').length, 1, q.prompt)
  }
}

// Independent keyboard inventory. The D row disambiguates two pairs of homophones.
const basic = [
  'a i u e o', 'ka ki ku ke ko', 'sa shi su se so', 'ta chi tsu te to',
  'na ni nu ne no', 'ha hi fu he ho', 'ma mi mu me mo', 'ya yu yo',
  'ra ri ru re ro', 'wa wo n', 'ga gi gu ge go', 'za ji zu ze zo',
  'da di du de do', 'ba bi bu be bo', 'pa pi pu pe po'
].join(' ').split(' ')
const signs = [...'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをんがぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽ']
const pairs = new Map(signs.map((sign, i) => [sign, basic[i]]))
assert.equal(pairs.size, 71)
for (const [i, prefix] of ['ky','sh','ch','ny','hy','my','ry','gy','j','by','py'].entries()) {
  for (const [j, small] of [...'ゃゅょ'].entries()) {
    pairs.set('きしちにひみりぎじびぴ'[i] + small, prefix + 'auo'[j])
  }
}
for (const [signs, keys] of [
  ['きって', 'kitte'], ['がっき', 'gakki'], ['かっこ', 'kakko'],
  ['おおきい', 'ookii'], ['ゆうべ', 'yuube'], ['こうこう', 'koukou']
]) pairs.set(signs, keys)

assert.deepEqual(Array.from(Kana.charts, c => c.id), ['hira', 'kata'])
for (const chart of Kana.charts) {
  const script = chart.id === 'hira' ? 'hiragana' : 'katakana'
  const display = s => script === 'katakana' ? Kana.katakana(s) : s
  const questions = chart.units.flatMap(unit => unit.questions)
  const board = Kana.keyboard(script)
  const readings = questions.filter(q => q.skill === 'kana reading' && q.audio)
  assert.equal(new Set(readings.map(q => q.audio)).size, pairs.size)
  assert.equal(new Set(readings.map(q => q.answers[0])).size, pairs.size)
  for (const [base, keys] of pairs) {
    const form = display(base)
    const read = readings.find(q => q.audio === form)
    const spell = questions.find(q => q.skill === 'kana spelling' && q.answers[0] === form)
    assert(read && spell, form)
    assert(read.prompt.includes(form) && spell.prompt.includes(keys), form)
    assert.equal(read.answers[0], keys, form)
    assert.equal(convert(keys), base, keys)
    assert.equal(spell.script, script, form)
    for (const c of form) assert(board.includes('data-key="' + c + '"'), c)
    const wrong = form.replace(/[ゃゅょャュョ]/u, c => String.fromCharCode(c.charCodeAt(0) + 1))
      .replace(/[っッ]/u, '')
    if (wrong !== form) assert.equal(check(spell, wrong), 'incorrect', form + ' vs ' + wrong)
  }
  for (const unit of chart.units) {
    for (const q of unit.questions) models(q)
    if (unit.example.includes('　') && unit.meaning.includes('　')) {
      const sounds = unit.meaning.split('　')
      const forms = unit.example.split('　')
      assert.equal(forms.length, sounds.length)
      forms.forEach((form, i) => assert.equal(display(convert(sounds[i])), form, form))
    }
  }
}
assert.equal(Kana.katakana(convert('ke-ki')), 'ケーキ')
assert.equal(convert('gakkou'), 'がっこう')
assert.equal(convert('happyakuen'), 'はっぴゃくえん')

// Check the actual teaching cues alongside the section numbers.
const targets = [
  [/は.*です/, /か/, /の/],
  [/これ.*どれ/, /この.*どの/, /ここ.*どこ/, /だれ.*の/, /も/, /じゃないです/, /ね.*よ/],
  [/ます.*ません/, /あした/, /を.*で.*に.*へ/, /に.*ごろ/, /ません.*か/, /あまり.*ぜんぜん/, /particle/i, /は.*を/]
]
for (const [i, lesson] of targets.entries()) {
  const pack = Course.find(p => p.id === 'lesson-' + (i + 1))
  assert.equal(pack.units.length, lesson.length)
  lesson.forEach((cue, j) => {
    const unit = pack.units[j]
    assert(unit.title.startsWith((i + 1) + '.' + (j + 1) + ' '), unit.title)
    assert.match(unit.explain + ' ' + unit.example, cue, unit.title)
  })
}

let total = 0
const skills = ['reading', 'writing', 'listening', 'speaking', 'grammar', 'practice']
for (const pack of Course) {
  for (const unit of pack.units) {
    for (const skill of skills) assert(unit.questions.some(q => q.skill === skill), unit.title + ' ' + skill)
    for (const q of unit.questions) {
      total++
      models(q)
      assert.equal(Boolean(q.audio), q.skill === 'listening', q.prompt)
      if (q.skill === 'listening') assert.match(q.audio, /[ぁ-んァ-ヶ一-龯]/u, q.prompt)
      if (q.skill === 'speaking') assert(!q.complete && !q.choices, q.prompt)
      if (q.skill === 'reading') assert(!/^[ぁ-ん]+$/u.test(q.answers[0]), q.prompt)
      if (q.complete && !q.choices) {
        // This assertion audits the current finite fields. It never sets the grade.
        assert(q.answers.every(a => /^(?:[0-9]+|[一二三四五六七八九十百千万円時]+|[はかもねよでに])$/u.test(a)), q.prompt)
      }
      if (!q.complete && !q.choices) assert.equal(check(q, 'another response'), 'unverified', q.prompt)
    }
  }
}
const kanji = Course.find(p => p.id === 'kanji')
assert.equal(kanji.units.map(u => u.title[0]).join(''), '一二三四五六七八九十百千万円時')
for (const [glyph, reading] of Object.entries({
  三: 'さんびゃく', 四: 'よじ', 六: 'ろっぴゃく', 九: 'くじ', 千: 'さんぜん', 時: 'なんじ'
})) {
  const unit = kanji.units.find(u => u.title[0] === glyph)
  assert(unit.questions.some(q => q.skill === 'speaking' && q.answers.includes(reading)), glyph)
}
console.log('Offline curriculum audit passed. ' + total + ' course questions, 18 grammar topics, 15 kanji, ' +
  pairs.size + ' keyboard round trips per script. Source scope is local content only.')
