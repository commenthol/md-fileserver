const assert = require('assert')
const defaults = require('../config')
const { markdown } = require('../lib/markd')

const source = `<div class="note" style="color: red"><span title="Hint">Notes</span>
<a href="/docs.md">Docs</a><img src="photo.png" alt="Photo" onload="">
<iframe title="Not supported"></iframe><script type="application/json">{}</script></div>`

describe('Markdown HTML policy', function () {
  it('preserves allowed HTML and strips disallowed tags and attributes', async function () {
    const html = await markdown('Notes', source, defaults)
    assert.match(html, /<div class="note"><span title="Hint">Notes<\/span>/)
    assert.match(html, /<a href="\/docs\.md">Docs<\/a>/)
    assert.match(html, /<img src="photo\.png" alt="Photo">/)
    assert.doesNotMatch(html, /<iframe|application\/json|\s(?:style|onload)=/)
  })

  it('keeps basic stylesheet rules scoped to the Markdown body', async function () {
    const html = await markdown(
      'Notes',
      `<style>
.red, img[alt=photo] { color: red; border: 1px solid gray; background-image: none }
@media print { .red { color: blue } }
</style>

<span class="red">Notes</span>`,
      defaults
    )
    assert.match(
      html,
      /<style>:where\(\.markdown-body\) \.red,:where\(\.markdown-body\) img\[alt=photo\]\{color:red;border:1px solid gray[;}]/
    )
    assert.doesNotMatch(html, /background-image|@media|color:blue/)
  })

  it('shows raw tags as text when HTML is turned off', async function () {
    const html = await markdown('Notes', '<span>Notes</span>', {
      ...defaults,
      markdownIt: { html: false }
    })
    assert.match(html, /&lt;span&gt;Notes&lt;\/span&gt;/)
    assert.doesNotMatch(html, /<span>/)
  })

  it('keeps MathML and inert task list checkboxes', async function () {
    const html = await markdown('Notes', '$x^2$\n\n- [x] Done', defaults)
    assert.match(html, /<math\b[^>]*>.*<msup>/)
    assert.match(html, /<input(?=[^>]*\bdisabled="")(?=[^>]*\btype="checkbox")/)
  })
})
