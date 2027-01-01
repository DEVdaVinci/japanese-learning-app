// node assets-check.mjs
// After Gradle copyLessons, add --gradle to require and verify its output.
import assert from 'node:assert/strict'
import { webcrypto } from 'node:crypto'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { runInNewContext } from 'node:vm'

const script = 'course-audio.js'
const folder = 'audio/lesson/'
const recordings = readdirSync(folder, { withFileTypes: true })
  .filter(entry => entry.isFile())
  .map(entry => folder + entry.name)
assert(recordings.length, 'No lesson recordings found')
const assets = [script, ...recordings]
const problems = []

function report(label, files) {
  if (files.length) problems.push(label + ' (' + files.length + '): ' + files.slice(0, 4).join(', '))
}

const window = {}
runInNewContext(readFileSync(script, 'utf8'), { window })
const mapped = new Set(Object.values(window.CourseAudio))
report('Unmapped recordings', recordings.filter(path => !mapped.has(path)))
report('Missing recording sources', [...mapped].filter(path => !recordings.includes(path)))
report('Empty assets', assets.filter(path => !readFileSync(path).length))
const html = readFileSync('index.html', 'utf8').replace(/<!--[\s\S]*?-->/g, '')
if (!/<script\b[^>]*\ssrc=["'](?:\.\/)?course-audio\.js["']/i.test(html)) {
  problems.push('index.html does not load ' + script)
}

// Execute only the build's asset selection and byte conversion. Avoid SDK,
// signing and build directory side effects while exercising the real ZIP loop.
function checkAndroidBuild() {
  const code = `
import ast, io, json, sys, zipfile
from pathlib import Path
tree = ast.parse(Path("build.py").read_text(encoding="utf8"))
functions = [node for node in tree.body if isinstance(node, ast.FunctionDef)
             and node.name in ("lesson_assets", "asset_bytes")]
loop, = [node for node in ast.walk(tree) if isinstance(node, ast.For)
         and ast.unparse(node.iter) == "lesson_assets()"
         and any(isinstance(item, ast.Attribute) and item.attr == "writestr"
                 for item in ast.walk(node))]
with zipfile.ZipFile(io.BytesIO(), "w") as apk:
    exec(compile(ast.Module(body=functions + [loop], type_ignores=[]), "build.py", "exec"))
    for path in json.load(sys.stdin):
        name = "assets/" + path
        if name not in apk.namelist():
            print("Missing", path)
            continue
        source = Path(path).read_bytes()
        if path.endswith(".js"):
            source = source.replace(b"\\r\\n", b"\\n")
        if apk.read(name) != source:
            print("Incorrect bytes", path)
        if path.endswith(".mp3") and apk.getinfo(name).compress_type != zipfile.ZIP_STORED:
            print("Compressed", path)
`
  const result = spawnSync(process.platform === 'win32' ? 'python' : 'python3', ['-B', '-c', code], {
    input: JSON.stringify(assets), encoding: 'utf8'
  })
  if (result.error) throw result.error
  assert.equal(result.status, 0, result.stderr)
  report('build.py', result.stdout.trim().split(/\r?\n/).filter(Boolean))
}

function checkGradle() {
  const gradle = readFileSync('android/build.gradle', 'utf8')
  const task = gradle.match(/tasks\.register\('copyLessons', Sync\) \{([\s\S]*?)^\}/m)?.[1]
  assert(task && /from\('\.\.'\)/.test(task) && /into assetDir/.test(task), 'Check copyLessons source and destination')
  assert(/assets\.srcDirs\s*=\s*\[assetDir\.get\(\).asFile\]/.test(gradle), 'Missing Android assets source')
  assert(/tasks\.named\('preBuild'\) \{[^}]*dependsOn[^\n}]*\bcopyLessons\b/.test(gradle), 'Missing preBuild dependency')
  const patterns = [...task.matchAll(/^\s*include\s+(.+)$/gm)]
    .flatMap(match => [...match[1].matchAll(/['"]([^'"]+)['"]/g)].map(item => item[1]))
  const included = path => patterns.some(pattern => {
    if (pattern.endsWith('/**')) return path.startsWith(pattern.slice(0, -2))
    if (pattern.startsWith('*.')) return !path.includes('/') && path.endsWith(pattern.slice(1))
    return path === pattern
  })
  report('Gradle excludes', assets.filter(path => !included(path)))

  const output = gradle.match(/def assetDir = layout.buildDirectory.dir\('([^']+)'\)/)?.[1]
  assert(output, 'Cannot locate Gradle lesson assets')
  const dir = 'android/build/' + output + '/'
  if (!existsSync(dir) && !process.argv.includes('--gradle')) {
    console.log('Gradle rules checked. Run copyLessons and use --gradle to verify generated files.')
    return
  }
  report('Missing Gradle copies', assets.filter(path => !existsSync(dir + path)))
  report('Incorrect Gradle copies', assets.filter(path =>
    existsSync(dir + path) && !readFileSync(dir + path).equals(readFileSync(path))))
}

// Install the real worker using local files only. Read back through fetch
// events after disconnecting, independently of the worker's inventory.
async function checkOffline() {
  const scope = 'https://local.invalid/course/'
  const prefix = new URL(scope).pathname
  const handlers = {}
  const stores = new Map()
  const caches = {
    async open(name) {
      if (!stores.has(name)) {
        const files = new Map()
        stores.set(name, {
          async put(key, response) { files.set(key.url || key, response) },
          async match(key) { return files.get(key.url || key)?.clone() },
          async keys() { return [...files.keys()].map(url => new Request(url)) },
          async delete(key) { return files.delete(key.url || key) }
        })
      }
      return stores.get(name)
    },
    async delete(name) { return stores.delete(name) },
    async match(key, options) { return stores.get(options.cacheName)?.match(key) }
  }
  let connected = true
  async function fetch(input) {
    const url = new URL(input.url || input, scope)
    if (!connected || !url.href.startsWith(scope)) throw Error('Unavailable: ' + url.href)
    const path = url.pathname.slice(prefix.length)
    const types = { html: 'text/html', mp3: 'audio/mpeg', js: 'text/javascript' }
    const type = types[path.split('.').pop()] || 'application/octet-stream'
    return new Response(readFileSync(path), { headers: { 'Content-Type': type } })
  }
  const self = {
    registration: { scope },
    clients: { async claim() {} },
    addEventListener(type, handler) { handlers[type] = handler }
  }
  runInNewContext(readFileSync('sw.js', 'utf8'), { self, caches, fetch, URL, Request, Response, crypto: webcrypto })
  function dispatch(type, props = {}) {
    let pending
    handlers[type]({ ...props, waitUntil(value) { pending = value }, respondWith(value) { pending = value } })
    return pending
  }
  await dispatch('install')
  await dispatch('activate')
  connected = false
  let status
  await dispatch('message', { data: { action: 'status' }, ports: [{ postMessage(value) { status = value } }] })
  if (!status?.withAudio || status.audio !== status.clips || status.audio < recordings.length) {
    problems.push('Installed pack reports ' + status?.audio + '/' + status?.clips + ' clips including legacy audio')
  }
  const missing = []
  for (const path of assets) {
    try {
      const response = await dispatch('fetch', { request: new Request(scope + path) })
      if (response.status !== 200 || !readFileSync(path).equals(Buffer.from(await response.arrayBuffer()))) {
        missing.push(path)
      }
    } catch (error) {
      if (!error.message.startsWith('Unavailable: ')) throw error
      missing.push(path)
    }
  }
  report('Missing or incorrect offline files', missing)
}

for (const check of [checkAndroidBuild, checkGradle, checkOffline]) {
  try {
    await check()
  } catch (error) {
    problems.push(check.name + ': ' + error.message)
  }
}
if (problems.length) {
  console.error(problems.join('\n'))
  process.exitCode = 1
} else {
  console.log('Verified course-audio.js and ' + recordings.length + ' lesson recordings across release asset checks.')
}
