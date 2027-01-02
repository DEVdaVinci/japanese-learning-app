import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'

const window = {}
vm.runInNewContext(readFileSync(new URL('./grading.js', import.meta.url), 'utf8'), {window})
const {check, review} = window.StrictGrade
const meaning = {skill:'en', answers:['tea', 'green tea'], complete:true}
const spelling = {skill:'kana', answers:['おちゃ'], complete:true}

test('matches whole listed variants and normalizes keyboard differences', () => {
  assert.equal(check(meaning, '  ＧＲＥＥＮ　 tea ').verdict, 'correct')
  assert.equal(check({...meaning, answers:["one's"]}, 'ONE’S').verdict, 'correct')
  assert.equal(check({...spelling, answers:['パン']}, 'ﾊﾟﾝ').verdict, 'correct')
  assert.equal(check({...spelling, answers:['が']}, 'か\u3099').verdict, 'correct')
  for (const input of ['tea, green tea', 'teapot', 'green', 'tea!', 't e a']) {
    assert.equal(check(meaning, input).verdict, 'incorrect')
  }
  assert.equal(check({...meaning, skill:'sayEn'}, 'Tea!').verdict, 'correct')
  assert.equal(check({...spelling, skill:'sayJa'}, 'お ちゃ。').verdict, 'correct')
  assert.equal(check({...spelling, skill:'speaking'}, 'お ちゃ。').verdict, 'correct')
  assert.equal(check({...meaning, skill:'speaking'}, 'green tea!').verdict, 'correct')
})

test('respects the requested script, long vowels and explicit alternatives', () => {
  const coffee = {...spelling, answers:['コーヒー', 'こーひー'], script:'katakana'}
  assert.equal(check(coffee, 'こーひー').verdict, 'incorrect')
  assert.equal(check(coffee, 'ｺｰﾋｰ').verdict, 'correct')
  assert.equal(check(coffee, 'コヒー').verdict, 'incorrect')
  assert.equal(check({...coffee, script:'hiragana'}, 'こーひー').verdict, 'correct')
  assert.equal(check(spelling, 'オチャ').verdict, 'incorrect')
  assert.equal(check({...spelling, script:'kana', complete:false}, 'ocha').verdict, 'incorrect')
  assert.equal(check({...spelling, answers:['Tシャツ', 'ティーシャツ']}, 'ティーシャツ').verdict, 'correct')
})

test('one-edit mistakes give a hint without credit', () => {
  for (const input of ['おちや', 'おちゃあ', 'おち', 'ちおゃ']) {
    const result = check(spelling, input)
    assert.equal(result.verdict, 'incorrect')
    assert.equal(result.close, true)
    assert.ok(result.reason)
  }
  assert.ok(check({...spelling, answers:['かっこ']}, 'がっこ').close)
  assert.ok(check({...meaning, answers:['水𠮷茶']}, '水茶').close)
  assert.equal(check(meaning, 'water').close, false)
  assert.equal(check(meaning, 'tea').close, false)
})

test('distinguishes missing evidence from skipping and known variants', () => {
  const partial = {...meaning, complete:false}
  assert.equal(check(partial, 'tea').verdict, 'correct')
  assert.equal(check(partial, 'teas').verdict, 'unverified')
  assert.equal(check({...meaning, answers:[]}, 'tea').verdict, 'unverified')
  assert.equal(check(null, 'tea').verdict, 'unverified')
  assert.equal(check(meaning, '　 ').verdict, 'skipped')
})

test('course number checks preserve the requested notation and script', () => {
  const browser = vm.createContext({})
  browser.window = browser
  for (const file of ['course.js','kana.js','practical.js','grading.js','course-fixes.js','answer-repairs.js']) {
    vm.runInContext(readFileSync(new URL(file, import.meta.url), 'utf8'), browser, {filename:file})
  }
  const {Course, Kana, CourseFixes, AnswerRepairs, StrictGrade} = browser
  CourseFixes(Course, Kana)
  AnswerRepairs(Course, Kana)
  const numbers = Course.find(p => p.id==='numbers').units
  const verdict = (q, input) => StrictGrade.check(q, input).verdict
  const clock = numbers[2].questions.find(q => q.skill==='reading')
  for (const answer of ['9:30','09:30','　０９：３０ ']) assert.equal(verdict(clock, answer),'correct',answer)
  for (const answer of ['9:03','21:30','09:3','９３０','⑨:30']) {
    assert.equal(verdict(clock, answer),'incorrect',answer)
  }
  const number = numbers[0].questions.find(q => q.skill==='writing')
  assert.equal(verdict(number,'し\u3099ゅうきゅう'),'correct')
  assert.equal(verdict(number,'　じゅうきゅう '),'correct')
  for (const answer of ['ジュウキュウ','じゅうきゆう','じゅきゅう','じゅうく','じゅう きゅう','十九']) {
    assert.equal(verdict(number,answer),'incorrect',answer)
  }
  const code = numbers[0].questions.find(q => q.skill==='listening')
  assert.equal(verdict(code,'０２７４'),'correct')
  for (const answer of ['274','0274円','02 74','０②７４','〇二七四']) {
    assert.equal(verdict(code,answer),'incorrect',answer)
  }
  // The clock and code have finite formats. English number descriptions remain open.
  const thousand = Course.find(p=>p.id==='kanji').units[11].questions.find(q=>q.skill==='reading')
  assert.equal(verdict(thousand,'１，０００'),'correct')
  assert.equal(verdict(thousand,'a grand'),'unverified')
})

function loadKana() {
  const browser = vm.createContext({window:{}})
  for (const file of ['kana.js','grading.js','course-fixes.js']) {
    vm.runInContext(readFileSync(new URL(file, import.meta.url), 'utf8'), browser)
  }
  const {Kana, CourseFixes, StrictGrade} = browser.window
  CourseFixes([], Kana)
  return {Kana, check:StrictGrade.check}
}

test('keyboard readings accept exact aliases and schedule an objective miss', () => {
  const {Kana, check} = loadKana()
  for (const chart of Kana.charts) {
    const display = chart.id === 'kata' ? Kana.katakana : value => value
    const readings = chart.units.flatMap(unit => unit.questions).filter(q => q.audio)
    const question = form => readings.find(q => q.audio === display(form))
    for (const input of ['shi','si',' ＳＩ ']) {
      assert.equal(check(question('し'), input).verdict, 'correct')
    }
    for (const input of ['i','s i','sii','shi!','し','shi/si']) {
      assert.equal(check(question('し'), input).verdict, 'incorrect', input)
    }
    const miss = check(question('あ'), 'i')
    assert.equal(miss.verdict, 'incorrect')
    assert.equal(review([], {...miss, at:0, skill:'kana reading'}).due, day)
    assert.equal(check(question('し'), ' ').verdict, 'skipped')
    const saved = {skill:'kana reading', answers:['shi'], complete:false}
    assert.equal(check(saved, 'si').verdict, 'correct')
    assert.equal(check(saved, 'i').verdict, 'incorrect')
    assert.equal(check({...saved, skill:'reading'}, 'si').verdict, 'unverified')
  }
})

test('every listed keyboard input converts to its own sign in both charts', () => {
  const {Kana, check} = loadKana()
  const html = readFileSync(new URL('index.html', import.meta.url), 'utf8')
  const norm = html.match(/^const norm=[^\r\n]+/m)[0]
  const converter = html.match(/const romaTable\s*=[\s\S]+?function fromRomaji\([\s\S]+?\n\}/)[0]
  const convert = vm.runInNewContext(norm+'\n'+converter+'\nfromRomaji')
  for (const chart of Kana.charts) {
    const display = chart.id === 'kata' ? Kana.katakana : value => value
    for (const q of chart.units.flatMap(unit => unit.questions).filter(q => q.audio)) {
      assert.equal(q.complete, true)
      for (const keys of q.answers) {
        assert.equal(display(convert(keys)), q.audio, keys)
        assert.equal(check(q, keys).verdict, 'correct')
      }
    }
  }
})

test('voicing and script distinguish keyboard readings from kana production', () => {
  const {Kana, check} = loadKana()
  for (const chart of Kana.charts) {
    const questions = chart.units.flatMap(unit => unit.questions)
    for (const [hira, keys, wrong] of [['じ','ji','di'],['ぢ','di','ji'],['ず','zu','du'],['づ','du','zu']]) {
      const kata = Kana.katakana(hira)
      const form = chart.id === 'kata' ? kata : hira
      const read = questions.find(q => q.audio === form)
      const spell = questions.find(q => q.skill === 'kana spelling' && q.answers[0] === form)
      assert.equal(check(read, keys).verdict, 'correct')
      assert.equal(check(read, wrong).verdict, 'incorrect')
      assert.equal(check(spell, form.normalize('NFD')).verdict, 'correct')
      for (const input of [keys, form === hira ? kata : hira, form.normalize('NFD')[0]]) {
        assert.equal(check(spell, input).verdict, 'incorrect', spell.prompt)
      }
    }
  }
})

const day = 86400000
const first = {at:0, skill:'kana', verdict:'correct'}
const next = {...first, at:day}
test('review grows only after delayed success and isolates skills', () => {
  assert.equal(review([], first).due, day)
  const history = Object.freeze([{...first, skill:'en', interval:30}, first])
  const result = review(history, next)
  assert.equal(result.interval, 2)
  assert.equal(result.due, 3 * day)
  assert.ok(result.rationale)
  assert.equal(review([first], {...next, startedAt:day - 1}).interval, 1)
  assert.equal(review([next, first], {...next, at:3 * day}).interval, 4)
  assert.equal(review([{at:0, ok:true, interval:6}], {...next, at:6 * day}).interval, 12)
})

test('settings bound intervals, adjust growth and distinguish effort and speed', () => {
  const settings = {minDays:2, maxDays:8, growth:3, slowMs:9000}
  const due = {...next, at:2 * day}
  const schedule = changes => review([first], {...due, ...changes}, settings)
  assert.equal(schedule({}).interval, 6)
  assert.equal(schedule({effort:'Easy'}).interval, 8)
  for (const changes of [{effort:'Hard'}, {ms:9001}, {assisted:true},
    {verdict:'skipped'}, {verdict:'incorrect', close:true}]) {
    assert.equal(schedule(changes).interval, 2)
  }
})

test('unverified and self-checked answers preserve the existing due date', () => {
  assert.equal(review([], {...first, verdict:'unverified'}).due, null)
  assert.equal(review([first], {...next, verdict:'unverified'}).due, day)
  assert.equal(review([first], {...next, selfChecked:true}).due, day)
  const saved = {...first, interval:12}
  assert.equal(review([saved], {...next, verdict:'unverified'}, {maxDays:5}).due, 12 * day)
})

test('spoken normalization keeps questions and English word boundaries distinct', () => {
  const spoken = {skill:'speaking', complete:true, answers:['そうです。']}
  assert.equal(check(spoken, 'そうです?').verdict, 'incorrect')
  assert.equal(check(spoken, 'そう です。').verdict, 'correct')
  assert.equal(check({...spoken, answers:['I am 日本人']}, 'Iam日本人').verdict, 'incorrect')
  assert.equal(check({...spoken, answers:['I am 日本人']}, 'I am 日 本 人').verdict, 'correct')
  assert.equal(check({...spoken, answers:['そうです?']}, 'そうです?').verdict, 'correct')
})

test('early retraining cannot postpone a scheduled check or grow its interval', () => {
  const original = Object.freeze({...first, interval:12, due:12*day})
  const early = {...first, at:day, startedAt:day}
  const earlyResult = review([original], early)
  assert.equal(earlyResult.due, 12*day)
  assert.equal(earlyResult.interval, 12)
  const history = [original, {...early, ...earlyResult}]
  const due = review(history, {...first, at:12*day, startedAt:12*day})
  assert.equal(due.interval, 24)
  assert.equal(due.due, 36*day)
  assert.equal(original.due, 12*day)
  // A session started before the deadline remains early even if submitted later.
  assert.equal(review(history, {...first, startedAt:12*day-1, at:12*day+1}).due, 12*day)
})

test('helped, missed and disputed retraining cannot replace independent evidence', () => {
  const original = Object.freeze({...first, interval:1, due:day})
  const early = {...first, at:1000}
  for (const changes of [{assisted:true}, {verdict:'incorrect'}, {verdict:'skipped'},
    {effort:'Hard'}]) {
    const result = review([original], {...early, ...changes})
    assert.equal(result.due, day)
    assert.equal(result.interval, 1)
  }
  const history = [original, {...early, verdict:'unverified', interval:50, due:51*day},
    {...early, selfChecked:true, interval:40, due:41*day}]
  assert.equal(review(history, next).interval, 2)
  assert.equal(review(history, next).due, 3*day)
  assert.equal(review([original], {...next, assisted:true}).interval, 1)
})
