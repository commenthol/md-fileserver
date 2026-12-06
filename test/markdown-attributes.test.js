const assert = require('assert')
const config = require('../config')
const { markdown } = require('../lib/markd')

const source = 'A *note*{#custom .note title="A label"}.'

describe('Markdown attribute allowlist', function () {
  it('allows only ids and classes', async function () {
    const html = await markdown('Notes', source, config)
    assert.match(html, /<em id="custom" class="note">note<\/em>/)
  })

  it('ignores an old allowlist setting', async function () {
    const html = await markdown('Notes', source, {
      ...config,
      markdownItAllowedAttributes: ['title']
    })
    assert.match(html, /<em id="custom" class="note">note<\/em>/)
  })

  it('keeps fenced-code attributes on the code element', async function () {
    const html = await markdown(
      'Notes',
      '```js {#sample .code}\nconst x = 1\n```',
      config
    )
    assert.match(html, /<pre><code id="sample" class="code language-js">/)
  })
})
