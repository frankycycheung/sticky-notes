const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const test = require('node:test')
const vm = require('node:vm')
const ts = require('typescript')

test('file drops reach only their own memo or manager webview', async (t) => {
  const callbacks = new Map()
  const listeners = new Map()
  let nextId = 0
  const previousWindow = global.window
  global.window = {
    __TAURI_INTERNALS__: {
      metadata: { currentWindow: { label: '' }, currentWebview: { label: '' } },
      transformCallback(callback) {
        const id = ++nextId
        callbacks.set(id, callback)
        return id
      },
      async invoke(command, args) {
        if (command === 'plugin:event|listen') {
          listeners.set(args.handler, args)
          return args.handler
        }
        if (command === 'plugin:event|unlisten') {
          listeners.delete(args.eventId)
          return
        }
        throw new Error(`Unexpected command: ${command}`)
      },
    },
    __TAURI_EVENT_PLUGIN_INTERNALS__: { unregisterListener() {} },
  }
  t.after(() => { global.window = previousWindow })

  const webview = await import('@tauri-apps/api/webview')
  const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'fileDrop.ts'), 'utf8')
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText
  const module = { exports: {} }
  vm.runInNewContext(code, {
    module,
    exports: module.exports,
    require: (name) => {
      if (name !== '@tauri-apps/api/webview') throw new Error(`Unexpected dependency: ${name}`)
      return webview
    },
  })

  const received = { 'note-1': [], 'note-2': [], main: [] }
  const stops = []
  for (const label of Object.keys(received)) {
    window.__TAURI_INTERNALS__.metadata.currentWindow.label = label
    window.__TAURI_INTERNALS__.metadata.currentWebview.label = label
    stops.push(await module.exports.listenForFileDrop((paths) => received[label].push(...paths)))
  }
  assert.deepEqual([...listeners.values()].map(({ target }) => target), [
    { kind: 'Webview', label: 'note-1' },
    { kind: 'Webview', label: 'note-2' },
    { kind: 'Webview', label: 'main' },
  ])

  function drop(label, paths) {
    for (const { event, target, handler } of listeners.values()) {
      if (target.kind === 'Any' || target.label === label) {
        callbacks.get(handler)({ event, payload: { paths } })
      }
    }
  }
  drop('note-1', ['C:\\image.png', 'C:\\file.pdf'])
  assert.deepEqual(received, { 'note-1': ['C:\\image.png', 'C:\\file.pdf'], 'note-2': [], main: [] })
  drop('note-2', ['C:\\other.txt'])
  drop('main', ['C:\\manager.txt'])
  assert.deepEqual(received, {
    'note-1': ['C:\\image.png', 'C:\\file.pdf'],
    'note-2': ['C:\\other.txt'],
    main: ['C:\\manager.txt'],
  })

  for (const stop of stops) await stop()
  assert.equal(listeners.size, 0)
})
