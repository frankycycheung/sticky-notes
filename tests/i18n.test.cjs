const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const test = require('node:test')
const vm = require('node:vm')
const ts = require('typescript')

function load(file, dependencies = {}) {
  const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8')
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText
  const module = { exports: {} }
  const context = {
    module,
    exports: module.exports,
    require: (name) => {
      if (!(name in dependencies)) throw new Error(`Unexpected dependency: ${name}`)
      return dependencies[name]
    },
    navigator: { language: 'en-US' },
    localStorage: { getItem: () => language },
  }
  vm.runInNewContext(code, context, { filename: file })
  return module.exports
}

let language = 'en'
const en = load('src/i18n/en.ts')
const zhHK = load('src/i18n/zh-HK.ts')
const i18n = load('src/i18n.ts', {
  react: {},
  '@tauri-apps/api/core': {},
  '@tauri-apps/api/event': {},
  './i18n/en': en,
  './i18n/zh-HK': zhHK,
})

test('locale dictionaries have the same keys', () => {
  assert.deepEqual(Object.keys(en.default).sort(), Object.keys(zhHK.default).sort())
})

test('new installs default to Hong Kong Traditional Chinese while saved choices persist', () => {
  language = null
  assert.equal(i18n.getLocale(), 'zh-HK')
  language = 'en'
  assert.equal(i18n.getLocale(), 'en')
})

test('legacy category names are localized without changing other names', () => {
  language = 'en'
  assert.equal(i18n.categoryLabel('默认'), 'Default')
  assert.equal(i18n.categoryLabel('学习'), 'Study')
  assert.equal(i18n.categoryLabel('Personal'), 'Personal')
  language = 'zh-HK'
  assert.equal(i18n.categoryLabel('默认'), '預設')
  assert.equal(i18n.categoryLabel('学习'), '學習')
  assert.equal(i18n.categoryLabel('Personal'), 'Personal')
})

test('known native errors are localized and unknown errors are preserved', () => {
  language = 'en'
  assert.equal(i18n.errorText('旧密码错误'), 'Incorrect current password')
  language = 'zh-HK'
  assert.equal(i18n.errorText('旧密码错误'), '目前密碼不正確')
  assert.equal(i18n.errorText('Unsupported image file type'), '不支援此圖片檔案類型')
  assert.equal(i18n.errorText('Other error'), 'Other error')
})

test('relative times and dates follow the selected language', () => {
  const threeMinutesAgo = new Date(Date.now() - 3 * 60 * 1000).toISOString().replace('T', ' ').replace('Z', '')
  language = 'en'
  assert.equal(i18n.relativeTime(threeMinutesAgo), '3 min ago')
  language = 'zh-HK'
  assert.equal(i18n.relativeTime(threeMinutesAgo), '3 分鐘前')
  const date = new Date(2020, 0, 2)
  assert.equal(i18n.formatDate(date), new Intl.DateTimeFormat('zh-HK', { month: 'short', day: 'numeric' }).format(date))
})
