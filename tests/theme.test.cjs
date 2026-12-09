const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const test = require('node:test')
const vm = require('node:vm')
const ts = require('typescript')

const source = fs.readFileSync(path.join(__dirname, '..', 'src/theme.ts'), 'utf8')
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText
const loadedModule = { exports: {} }
let savedTheme = null
const context = {
  module: loadedModule,
  exports: loadedModule.exports,
  localStorage: { getItem: () => savedTheme },
  document: { documentElement: { style: { setProperty: () => {} } } },
}

vm.runInNewContext(code, context, { filename: 'src/theme.ts' })

test('new installs default to the light theme while saved themes persist', () => {
  assert.equal(loadedModule.exports.loadTheme().name, 'light')
  savedTheme = JSON.stringify({ name: 'dark', customColor: '#4C9EEB' })
  assert.equal(loadedModule.exports.loadTheme().name, 'dark')
})
