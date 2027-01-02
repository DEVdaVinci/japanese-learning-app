import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'

const read = name => readFileSync(new URL(name, import.meta.url), 'utf8')
const script = read('index.html').split('<script>')[1].split('</script>')[0]
const rules = script.slice(script.indexOf('let lesson='), script.indexOf('const sample='))
const context = vm.createContext({window:{}})
const {wordKey, grade, matchesMeaning, acceptsKana} = vm.runInContext(
  rules + '\n({wordKey, grade, matchesMeaning, acceptsKana})', context)
for (const file of ['grading.js', 'legacy-grade.js']) vm.runInContext(read(file), context, {filename:file})
const strict = context.window.LegacyGrade
const tea = ['おちゃ', 'Tea', 'green tea']
const water = ['みず', 'water']
const words = [tea, water, ['パン', 'bread'], ['Tシャツ', 'T-shirt', 't shirt']]
const prefs = {strictLegacy:true}

test('opt-in only at creation, preserved across resume and protected during trials and their reviews', () => {
  for (const old of [undefined, {}, {strictLegacy:'true'}, {strictLegacy:1}]) {
    assert.equal(strict.eligible(old, words), false)
    assert.doesNotMatch(strict.setting(old), / checked/)
  }
  assert.match(strict.setting(prefs), /<label[^>]*><input type="checkbox" data-pref="strictLegacy" checked>/)
  const trial = {version:1, items:[{key:wordKey(tea), word:tea, extra:true}]}
  const sessions = [{trial}]
  assert.equal(strict.eligible(prefs, words, trial), false)
  assert.equal(strict.eligible(prefs, words, null, sessions), false)
  assert.equal(strict.eligible(prefs, [water], null, sessions), true)
  assert.equal(strict.enabled({prefs}), false)
  assert.equal(strict.enabled({strictLegacy:1, trial}), false)
  const run = {strictLegacy:1, prefs:{strictLegacy:false}}
  assert.equal(strict.enabled(JSON.parse(JSON.stringify(run))), true)
  assert.equal(strict.enabled({strictLegacy:2}), false)
})

test('loading the checker leaves the inline experiment and baseline matcher intact', () => {
  assert.equal(acceptsKana('おちゃ', '〜おちゃ'), true)
  assert.equal(matchesMeaning(tea, 'ＧＲＥＥＮ ＴＥＡ', words), false)
  assert.equal(grade([0, 1], [water, tea], 'rebuild').filter(row => row.ok).length, 2)
  assert.equal(grade([0, 1], [tea, tea], 'rebuild').filter(row => row.ok).length, 1)
})

test('typed English uses full labels, recognized alternatives and explicit rejects', () => {
  assert.match(strict.meaningPrompt(tea), /one word/)
  assert.match(strict.meaningPrompt(['なん', 'what before a counter']), /4 words/)
  for (const kind of ['meaning','en']) {
    const check = (input, rejects) => strict.check(words, 0, kind, input, [], rejects)
    assert.equal(check(' ＧＲＥＥＮ　 tea ').ok, true)
    assert.equal(check('water').ok, false)
    assert.equal(check('tepid', ['tepid']).ok, false)
    assert.equal(check('tea', ['TEA']).ok, null)
    for (const input of ['tea!', 'teapot', 'green', 'a cup of tea', 'teas']) {
      assert.equal(check(input).verdict, 'unverified')
      assert.equal(check(input).verified, false)
      assert.equal(check(input).ok, null)
    }
    assert.equal(check('  ').verdict, 'skipped')
  }
})

test('correction uses the pinned checker without regrading the original or overriding self-checks', () => {
  const run = {strictLegacy:1, words}
  const original = strict.practice(run, 0, 'en', 'cuppa', null)
  assert.equal(original.ok, null)
  assert.equal(strict.practice(run, 0, 'en', 'tea', null).ok, true)
  assert.equal(original.ok, null)
  assert.equal(strict.practice(run, 0, 'ink', 'おちゃ', null).ok, true)
  for (const rating of [true, false]) assert.equal(strict.practice(run, 0, 'ink', '', rating), null)
  for (const mode of ['sayJa','sayEn','roma']) assert.equal(strict.practice(run, 0, mode, 'tea'), null)
  assert.equal(strict.practice({prefs,words}, 0, 'en', 'tea'), null)
  assert.equal(strict.practice({...run,trial:{}}, 0, 'en', 'tea'), null)
})

test('shared aliases and identical prompts stay ungraded across the lesson', () => {
  const cards = [['これ','this thing','this'], ['この','this before a noun','ＴＨＩＳ']]
  assert.equal(strict.check(cards, 0, 'meaning', 'this').ok, null)
  assert.equal(strict.check(cards, 0, 'meaning', 'this thing').ok, true)
  assert.equal(strict.rebuild(cards, [0], [['これ','this']])[0].ok, null)
  const homophones = [['はし','bridge'], ['はし','chopsticks']]
  assert.equal(strict.check(homophones, 1, 'meaning', 'bridge').ok, null)
  assert.equal(strict.check(homophones, 1, 'choice', 'chopsticks', [0,1]).ok, null)
  assert.equal(strict.check([tea, ['こうちゃ','ＴＥＡ']], 0, 'review', 'おちゃ').ok, null)
})

test('spelling and corrective typing use the model script, width and explicit readings', () => {
  for (const kind of ['kana', 'ink', 'spelling', 'retry', 'review']) {
    assert.equal(strict.check(words, 2, kind, 'ﾊﾟﾝ').ok, true)
    assert.equal(strict.check(words, 2, kind, 'ぱん').ok, false)
    assert.equal(strict.check(words, 0, kind, 'おちや').close, true)
    for (const input of ['おちや', 'お茶', 'お ちゃ', 'オチャ', '〜おちゃ', 'ocha']) {
      assert.equal(strict.check(words, 0, kind, input).ok, false)
    }
    assert.equal(strict.check(words, 3, kind, 'Ｔシャツ').ok, true)
    assert.equal(strict.check(words, 3, kind, 'ティーシャツ').ok, true)
    assert.equal(strict.check(words, 3, kind, 'ティシャツ').ok, false)
  }
})

test('recognition offers distinct choices and only scores a unique displayed label', () => {
  const cards = [...words, ['こうちゃ','green tea'], ['おみず','ＷＡＴＥＲ']]
  const options = strict.distractors(cards, 0, [4,1,5,3,2])
  assert.deepEqual([...options], [1,3,2])
  const choose = (input, choices = [0,...options]) => strict.check(cards, 0, 'choice', input, choices)
  assert.equal(choose('Tea').ok, true)
  assert.equal(choose('water').ok, false)
  assert.equal(choose('green tea').ok, null)
  assert.equal(choose('Tea', [0,4]).ok, null)
  assert.equal(choose('Tea', [0]).ok, null)
})

test('rebuild reserves correct pairs before diagnosing blanks, moved rows and duplicates', () => {
  const rows = strict.rebuild(words, [0,1,2,3], [
    ['みず','aqua'], ['ﾊﾟﾝ','bread'], ['おちゃ','green tea'], ['ティーシャツ','t shirt']
  ])
  assert.deepEqual(Array.from(rows, row => row.id), [1,2,0,3])
  assert.deepEqual(Array.from(rows, row => row.ok), [null,true,true,true])
  assert.equal(rows[0].matched, undefined)
  assert.equal(rows[2].matched, 0)
  assert.deepEqual({...strict.summary(rows)}, {right:3,n:3,ungraded:1})
  const duplicate = strict.rebuild(words, [0,1], [water,water])
  assert.equal(duplicate.filter(row => row.ok).length, 1)
  assert.equal(duplicate.find(row => !row.ok).id, 0)
  const crossed = strict.rebuild(words, [0,1], [['みず','tea'],['おちゃ','water']])
  assert.ok(crossed.every(row => row.ok === false))
  const blank = strict.rebuild(words, [2,0], [['',''], ['パン','bread']])
  assert.equal(blank[0].verdict, 'skipped')
  assert.equal(blank[0].id, 0)
  assert.equal(blank[1].matched, 2)
  const rejects = strict.rebuild(words, [0], [['おちゃ','tepid']], {0:['tepid']})
  assert.equal(rejects[0].ok, false)
  const sameKana = [['はし','bridge'], ['はし','chopsticks']]
  const moved = strict.rebuild(sameKana, [0,1], [sameKana[1],sameKana[0]])
  assert.deepEqual(Array.from(moved, row => row.matched), [1,0])
})

test('ambiguous rebuild stays ungraded, correction is accessible and escapes user text', () => {
  const cards = [['なん','what before a counter','what'], ['なに','what alone','what']]
  const rows = strict.rebuild(cards, [0,1], [['なん','what'], ['なに','what']])
  assert.deepEqual({...strict.summary(rows)}, {right:0,n:0,ungraded:2})
  const feedback = strict.correction(rows[0], ['なん','<img src=x>', 'a & b'])
  assert.match(feedback, /role="status"/)
  assert.match(feedback, /Ungraded/)
  assert.match(feedback, /lang="ja"/)
  assert.doesNotMatch(feedback, /<img/)
  assert.match(feedback, /a &amp; b/)
  assert.equal(rows[0].ok, null)
})
