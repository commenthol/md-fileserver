const createDOMPurify = require('dompurify')
const { JSDOM } = require('jsdom')

const { window } = new JSDOM()
const purifier = createDOMPurify(window)

const styleProperties = (
  'color background-color border border-color border-radius border-style border-width ' +
  'font-size font-style font-weight height line-height margin margin-bottom margin-left ' +
  'margin-right margin-top max-height max-width min-height min-width padding padding-bottom ' +
  'padding-left padding-right padding-top text-align text-decoration width'
).split(' ')
const simpleSelector = /^(?![>+~])(?:[a-z0-9_#.* >+~-]|\[alt=[a-z0-9_-]+\])+$/i
const literalValue = /^[a-z0-9#%.,+ -]+$/i
const rgbColor = /\brgba?\([0-9%., +/-]+\)/gi

function sanitizeStyle(css) {
  const sheet = new window.CSSStyleSheet()
  try {
    sheet.replaceSync(css)
  } catch {
    return ''
  }

  const rules = []
  for (const rule of sheet.cssRules) {
    if (!(rule instanceof window.CSSStyleRule)) continue
    const selectors = rule.selectorText
      .split(',')
      .map((selector) => selector.trim())
    if (!selectors.every((selector) => simpleSelector.test(selector))) continue

    const declarations = []
    for (const property of styleProperties) {
      const value = rule.style.getPropertyValue(property).trim()
      if (literalValue.test(value.replace(rgbColor, 'color'))) {
        declarations.push(`${property}:${value}`)
      }
    }
    if (declarations.length) {
      const scoped = selectors.map(
        (selector) => `:where(.markdown-body) ${selector}`
      )
      rules.push(`${scoped.join(',')}{${declarations.join(';')}}`)
    }
  }
  return rules.join('\n')
}

// Keep document CSS local and limit it to literal presentation values.
purifier.addHook('uponSanitizeElement', (node, { tagName }) => {
  if (tagName === 'style') node.textContent = sanitizeStyle(node.textContent)
})

// Only render inert checkboxes, which the task-list plugin uses.
purifier.addHook('beforeSanitizeAttributes', (node) => {
  if (node.nodeName === 'INPUT') {
    node.setAttribute('type', 'checkbox')
    node.setAttribute('disabled', '')
  }
})

const policy = {
  ALLOWED_TAGS: (
    'a abbr b blockquote br caption cnfl-status code col colgroup dd del details div ' +
    'dl dt em figcaption figure h1 h2 h3 h4 h5 h6 hr i img input kbd li mark ol p pre ' +
    's samp small span strong style sub summary sup table tbody td th thead tfoot tr u ul var wbr ' +
    'math semantics annotation maction menclose merror mfrac mi mmultiscripts mn mo mover ' +
    'mpadded mphantom mprescripts mroot mrow ms mspace msqrt mstyle msub msubsup msup ' +
    'mtable mtd mtext mtr munder munderover none'
  ).split(' '),
  ALLOWED_ATTR: (
    'alt aria-hidden aria-label checked class color colspan disabled height href id open ' +
    'rowspan scope src start title type width ' +
    'data-macro-name data-macro-parameters data-macro-schema-version ' +
    'data-macro-body-type data-macro-default-parameter ' +
    'accent accentunder columnalign columnlines columnspacing display displaystyle encoding ' +
    'fence linethickness lspace mathbackground mathcolor mathsize mathvariant maxsize minsize ' +
    'movablelimits notation rowalign rowlines rowspacing rspace scriptlevel separator ' +
    'stretchy symmetric voffset xmlns'
  ).split(' '),
  ALLOW_ARIA_ATTR: false,
  ALLOW_DATA_ATTR: false,
  FORCE_BODY: true
}

module.exports = (html) => purifier.sanitize(html, policy)
