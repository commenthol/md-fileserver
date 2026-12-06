const _template = require('lodash/template')
const fs = require('fs')
const path = require('path')
const defaults = require('../config.js')
const { renderPage } = require('./markd.js')
const { contentSecurityPolicy } = require('./utils.js')

function renderConfig({ highlightStyles }) {
  const styles = fs
    .readdirSync(highlightStyles)
    .filter((file) => path.extname(file) === '.css')
    .map((file) => path.basename(file, '.css'))

  const tmpl = _template(
    fs.readFileSync(path.resolve(__dirname, 'pages', 'config.md'))
  )

  return (req, res) => {
    // The app-owned form must not depend on document rendering options.
    const data = tmpl({
      ...req._config,
      styles,
      markdownIt: { ...defaults.markdownIt, ...req._config.markdownIt }
    })

    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': contentSecurityPolicy
    })
    res.end(renderPage(req.url, data, req._config))
  }
}

function updateConfig(appConfig) {
  return (req, res) => {
    const obj = {}
    const { port, filter, confluenceHtml, confluencer, highlight, darkMode } =
      req.body
    if (port && port >= 1000 && port <= 65535) {
      obj.port = parseInt(port)
    }
    obj.filter = filter === 'on'
    obj.confluencer = confluencer === 'on'
    obj.confluenceHtml = confluenceHtml === 'on'
    obj.darkMode = darkMode === 'on'
    if (highlight) {
      obj.template = {
        highlight
      }
    }
    if (req.body.markdownItOptions === '1') {
      obj.markdownIt = {
        html: req.body.markdownHtml === 'on',
        linkify: req.body.markdownLinkify === 'on',
        typographer: req.body.markdownTypographer === 'on'
      }
    }
    appConfig.set(obj)
    // console.log(appConfig.config)
    res.redirect(req.url)
  }
}

module.exports = {
  renderConfig,
  updateConfig
}
