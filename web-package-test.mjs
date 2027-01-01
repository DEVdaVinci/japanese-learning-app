// node web-package-test.mjs — inspect the published inputs without a Docker daemon.
import assert from 'node:assert/strict'
import { readFileSync, statSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const source = path => new URL(path, import.meta.url)
const text = path => readFileSync(source(path), 'utf8')
const root = 'https://study.invalid/'
const html = text('index.html')
const manifest = JSON.parse(text('app.webmanifest'))
assert.match(html, /<link rel="manifest" href="app\.webmanifest">/)
assert.equal(new URL(manifest.start_url, root).href, root)
assert.equal(new URL(manifest.scope, root).href, root)
assert.equal(manifest.display, 'standalone')

// Ask the real worker for its file inventory, including dynamically mapped clips.
const { inventory, lessonAudio } = runInNewContext(text('sw.js') + '\n;({inventory,lessonAudio})', {
  self: { registration: { scope: root }, addEventListener() {} }, URL
})
const pack = inventory(html)
assert.equal(pack.version, text('VERSION').trim())
const recordings = new Set([...pack.recordings, ...lessonAudio(text('course-audio.js'))])
assert(pack.recordings.length && recordings.size > pack.recordings.length)
const required = new Set(['sw.js', 'audio/LICENSE.txt', 'audio/README.md'])
for (const href of [...pack.lessons, ...recordings]) {
  assert(href.startsWith(root), 'External dependency ' + href)
  required.add(new URL(href).pathname.slice(1))
}
for (const icon of manifest.icons) assert(required.has(icon.src), 'Missing offline icon ' + icon.src)

// Only support this project's simple root, directory and single-star rules.
// Docker evaluates paths including excluded parents, with the last match winning.
const rules = text('.dockerignore').split(/\r?\n/).filter(line => line && !line.startsWith('#')).map(line => {
  assert.match(line, /^!?[a-zA-Z0-9_./*-]+$/)
  assert(!line.includes('**'), 'Extend fixture before using recursive wildcards')
  const pattern = line.replace(/^!|\/$/g, '').replaceAll('.', '\\.').replaceAll('*', '[^/]*')
  return { include: line.startsWith('!'), match: new RegExp('^' + pattern + '(?:/|$)') }
})
const shipped = path => rules.findLast(rule => rule.match.test(path))?.include ?? true
for (const path of required) {
  assert(shipped(path), 'Docker excludes required file ' + path)
  const file = statSync(source(path))
  assert(file.isFile() && file.size > 0, 'Missing content ' + path)
}
for (const path of ['AGENTS.md', 'private.js', 'private.css', 'test.cjs', 'web-package-test.mjs',
  'android/build/app.apk', 'build/index.html', 'audio/private.mp3', 'audio/lesson/private.txt',
  'icons/private.png', 'course/notes.txt', 'backup.json', '.git/config']) {
  assert(!shipped(path), 'Unexpected published file ' + path)
}
const image = text('Dockerfile')
assert.match(image, /^COPY \. \.\/$/m)
assert.match(image, /listen 8080;/)
assert.match(image, /application\/manifest\+json webmanifest;/)
assert.match(image, /application\/javascript js;/)
assert.match(image, /Cache-Control "no-cache"/)
console.log('PWA ' + pack.version + ' package inputs passed: ' + pack.lessons.length +
  ' app files, ' + recordings.size + ' recordings, worker and audio credits. Static check only.')
