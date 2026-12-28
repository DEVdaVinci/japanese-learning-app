import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import vm from 'node:vm'

const html = readFileSync('index.html', 'utf8')
const script = html.split('<script>')[1].split('</script>')[0]
new vm.Script(script)
const rules = script.slice(script.indexOf('const lesson='), script.indexOf('let size='))
const { plan, grade } = vm.runInNewContext(rules + '\n({plan,grade})')
for (const [words, full, short] of [[2, 2, 2], [6, 16, 12], [12, 44, 36]]) {
    for (const cumulative of [true, false]) {
        const steps = plan(words, cumulative)
        const count = steps.reduce((sum, step) => sum + step.items.length, 0)
        assert.equal(count, cumulative ? full : short)
        assert.equal(steps.flatMap(step => step.learn || []).join(), Array.from({length: words}, (_, i) => i).join())
    }
}
const tea = ['おちゃ', 'Tea']
const water = ['みず', 'water']
const score = rows => grade([0, 1], rows, 'rebuild').filter(row => row.ok).length
assert.equal(score([water, tea]), 2)
assert.equal(score([tea, tea]), 1)
assert.equal(score([['おちゃ', 'water'], ['みず', 'tea']]), 0)
assert.equal(score([['おちや', 'tea'], water]), 1)
console.log('Lesson plans, pair matching, duplicates and small kana passed.')
