const assert = require('assert')
const { validatePath } = require('../lib/middlewares')
const { isWin32 } = require('../lib/utils')

const root = isWin32 ? '/C:' : ''

describe('file path validation', function () {
  const parentCases = [
    ['plain parent segment', '../notes.md'],
    ['encoded separator', encodeURIComponent('../notes.md')],
    ['encoded parent segment', '%2E%2e/notes.md'],
    ['multiple encoded parent segments', encodeURIComponent('../../notes.md')],
    ['trailing parent segment', '..']
  ]
  if (isWin32) {
    parentCases.push([
      'encoded Windows separator',
      encodeURIComponent('..\\notes.md')
    ])
  }

  for (const [name, suffix] of parentCases) {
    it(`rejects ${name} before file handling`, function (done) {
      validatePath({ url: `${root}/docs/${suffix}` }, null, (err) => {
        assert.strictEqual(err?.status, 403)
        done()
      })
    })
  }

  it('leaves literal percent sequences in filenames after one decode', function (done) {
    const basename = 'notes%2f2026.md'
    const req = { url: `${root}/docs/${encodeURIComponent(basename)}` }
    validatePath(req, null, (err) => {
      assert.ifError(err)
      assert.strictEqual(req.url, `${root}/docs/${basename}`)
      done()
    })
  })

  it('checks the normalized path against the system denylist', function () {
    const systemPath = isWin32 ? '/Windows/System32' : '/etc'
    validatePath({ url: `${root}/.${systemPath}` }, null, (err) => {
      assert.strictEqual(err?.status, 403)
    })
  })

  it('rejects malformed URL encoding and NUL bytes', function () {
    for (const invalid of ['%', '%00']) {
      validatePath({ url: `${root}/docs/${invalid}` }, null, (err) => {
        assert.strictEqual(err?.status, 400)
      })
    }
  })
})
