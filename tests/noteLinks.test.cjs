const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const test = require('node:test')
const vm = require('node:vm')
const ts = require('typescript')

const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'noteLinks.ts'), 'utf8')
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText
const loaded = { exports: {} }
vm.runInNewContext(code, { module: loaded, exports: loaded.exports, URL })

test('links text URLs and keeps trailing punctuation outside the link', () => {
  const parts = JSON.parse(JSON.stringify(loaded.exports.splitNoteLinks('Visit https://example.com/page, or www.example.com and google.com.')))
  assert.deepEqual(parts, [
    { text: 'Visit ' },
    { text: 'https://example.com/page', href: 'https://example.com/page' },
    { text: ', or ' },
    { text: 'www.example.com', href: 'https://www.example.com/' },
    { text: ' and ' },
    { text: 'google.com', href: 'https://google.com/' },
    { text: '.' },
  ])
})

test('normalizes links while rejecting unsafe or invalid protocols', () => {
  assert.equal(loaded.exports.normalizeNoteLink('www.example.com'), 'https://www.example.com/')
  assert.equal(loaded.exports.normalizeNoteLink('google.com'), 'https://google.com/')
  assert.equal(loaded.exports.normalizeNoteLink('mailto:hello@example.com'), 'mailto:hello@example.com')
  assert.equal(loaded.exports.normalizeNoteLink('javascript:alert(1)'), null)
  assert.equal(loaded.exports.normalizeNoteLink('https://'), null)
})

test('does not turn email addresses into web links', () => {
  const parts = JSON.parse(JSON.stringify(loaded.exports.splitNoteLinks('Contact hello@example.com')))
  assert.deepEqual(parts, [{ text: 'Contact hello@example.com' }])
})
