import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'

const read = file => readFileSync(new URL(file, import.meta.url), 'utf8')
const env = vm.createContext({})
env.window = env
for (const file of ['course.js', 'kana.js', 'grading.js', 'course-fixes.js', 'answer-repairs.js', 'testout.js']) {
  vm.runInContext(read(file), env, {filename:file})
}
env.CourseFixes(env.Course, env.Kana)
env.AnswerRepairs(env.Course, env.Kana)
const {Course, StrictGrade, Testout} = env
const items = Course.flatMap(pack => pack.units.flatMap((section, index) => {
  const unit = pack.id + '/' + index
  return section.questions.map((q, i) => ({
    ...q, key:unit+'/'+i, unit, chapter:pack.id, section:section.title
  }))
}))
const originals = new Map(items.map(q => [q.key, q]))
const forms = Testout.forms(items)
const grade = (q, input) => StrictGrade.check(q, input).verdict

test('each section gets one fresh question per supported skill, with stable review keys', () => {
  const practice = new Set(items.flatMap(q => [q.prompt, q.audio]))
  assert.equal(forms.length, 153)
  assert.equal(new Set(forms.map(q => q.formId)).size, 153)
  assert.equal(new Set(forms.map(q => q.prompt)).size, 153)
  for (const pack of Course) {
    for (const [index, section] of pack.units.entries()) {
      const unitItems = items.filter(q => q.unit === pack.id+'/'+index)
      const checks = Testout.forms(unitItems)
      assert.deepEqual(Array.from(checks, q => q.skill).sort(), ['grammar','practice','reading'], section.title)
      for (const q of checks) {
        const original = originals.get(q.key)
        for (const field of ['key','unit','chapter','section','skill']) {
          assert.equal(q[field], original[field], q.key+' '+field)
        }
        assert.equal(q.formId, 'v1/'+q.key)
        assert(!practice.has(q.prompt) && !/^Delayed/i.test(q.prompt), q.key)
        assert(q.feedback?.trim() && q.feedback !== original.feedback, q.key)
        assert(!q.audio && !q.free && !q.assisted, q.key)
        for (const oldAnswer of original.answers) assert.equal(grade(q, oldAnswer), 'incorrect', q.key)
      }
    }
  }
})

test('new keys grade only the specified response, including width and case variants', () => {
  const readings = [
    ['4','2'], ['１４：３０','2:30'], ['まい','Yuka'],
    ['200','500'], ['80','50'], ['LISTENER','speaker'], ['あき','Riku'],
    ['2','3'], ['Maki','Aki'], ['directions','confirmation'],
    ['HaNaSu','hanashi'], ['watching','reading'], ['café','university'],
    ['09:30','8:00'], ['friday','Saturday'], ['coffee','juice'],
    ['object','place'], ['Saturday','Sunday'],
    ['１０１','110'], ['21','12'], ['15','3'], ['420','402'], ['17','5'],
    ['650','605'], ['705','750'], ['20','8'], ['190','109'], ['918','980'],
    ['2150','2500'], ['5030','5300'], ['12500','1250'], ['350','3'], ['14','2']
  ]
  let index = 0
  for (const q of forms) {
    assert.equal(q.complete, true)
    for (const value of q.answers) {
      assert.equal(grade(q, value), 'correct', q.key)
      assert.equal(grade(q, value+'!'), 'incorrect', q.key)
    }
    assert.equal(grade(q, '  '), 'skipped')
    if (q.skill === 'reading' && /^(lesson-[123]|kanji)\//.test(q.unit)) {
      assert(!q.choices)
      const [accepted, rejected] = readings[index++]
      assert.equal(grade(q, accepted), 'correct', q.key)
      assert.equal(grade(q, rejected), 'incorrect', q.key)
    } else if (q.skill !== 'reading') {
      assert.equal(new Set(q.choices).size, 3)
      assert.equal(q.choices.filter(c => grade(q, c) === 'correct').length, 1, q.key)
      for (const c of q.choices.filter(c => c !== q.answers[0])) assert.equal(grade(q, c), 'incorrect')
    }
  }
  assert.equal(index, readings.length)
})

test('new scenarios distinguish corrections, word order and who is speaking', () => {
  const readings = [
    ['WA','ha'], ['second','first'], ['water','coffee'],
    ['２４','42'], ['36000','30600'], ['１９：３０','07:30'],
    ['なお','Eri'], ['278','274'], ['guide','reporter'], ['100','1000'],
    ['Thursday','Tuesday'], ['dorm','home'], ['east','west'], ['15','14'],
    ['desk','drawer'], ['printing','sending'], ['radio','television'], ['west','east']
  ]
  const checks = forms.filter(q => q.skill==='reading' && !/^(lesson-[123]|kanji)\//.test(q.unit))
  assert.equal(checks.length, readings.length)
  for (const [i,q] of checks.entries()) {
    const [accepted, rejected] = readings[i]
    assert.equal(grade(q,accepted),'correct',q.key)
    assert.equal(grade(q,rejected),'incorrect',q.key)
  }
  for (const [unit,correct,wrong] of [
    ['lesson-1/1','れきしです。','にじです。'],
    ['lesson-2/0','500 yen','50 yen'],
    ['lesson-3/0','はたらく','はたらきる'],
    ['lesson-3/2','こうえんでひるごはんをたべます。うちにかえります。','うちでひるごはんをたべます。こうえんにいきます。'],
    ['kanji/7','八千八十円','八千八百円'],
    ['kanji/12','三万千円','三万百円'],
    ['advanced-3/1','料金は九百円から六百円に変更になりました。','料金は六百円から九百円に変更になりました。']
  ]) {
    const q = forms.find(q => q.unit===unit && q.skill==='practice')
    assert(q.choices.includes(correct) && q.choices.includes(wrong),unit)
    assert.equal(grade(q,correct),'correct',unit)
    assert.equal(grade(q,wrong),'incorrect',unit)
  }
})

test('kanji price and clock readings have one key and independent cues within the test', () => {
  const readings = [
    'いちえん','にひゃくえん','さんぜんごひゃくえん','よんせんえん','ごひゃくにじゅうえん',
    'ろくせんえん','ななまんえん','はっぴゃくえん','きゅうせんえん','じゅうまんえん',
    'ろっぴゃくえん','はっせんえん','よんまんえん','にせんえん','くじ'
  ]
  for (const [i, answer] of readings.entries()) {
    const checks = forms.filter(q => q.unit==='kanji/'+i)
    const grammar = checks.find(q => q.skill==='grammar')
    assert.equal(grade(grammar,answer), 'correct', grammar.key)
    const siblings = items.filter(q => q.unit===grammar.unit && ['practice','listening'].includes(q.skill))
    for (const q of checks) {
      for (const other of [...siblings, ...checks]) {
        if (other.key===q.key) continue
        for (const value of q.answers) {
          assert(!other.prompt.includes(value) && !other.audio?.includes(value) &&
            !other.choices?.includes(value), q.key+' answer visible in '+other.key)
        }
      }
    }
  }
})

test('unsupported items and delayed checks stay out, and saved sessions cannot mutate the bank', () => {
  const q = originals.get('lesson-1/0/0')
  const unsupported = items.filter(item => !['reading','grammar','practice'].includes(item.skill))
  assert.equal(Testout.forms([...unsupported, {...q, prompt:'Delayed recall · hidden'}]).length, 0)
  const saved = JSON.stringify(items)
  const queue = Testout.forms(items)
  for (const check of queue) {
    check.answers.pop()
    check.choices?.reverse()
  }
  assert.equal(JSON.stringify(items), saved)
  assert.deepEqual(Testout.forms(items), forms)
})
