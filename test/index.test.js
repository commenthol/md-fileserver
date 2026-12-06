const os = require('os')
const fs = require('fs')
const { resolve } = require('path')
const assert = require('assert')
const request = require('supertest')
const { filename2uri, homedir } = require('../lib/utils')

const { setupApp, start, appConfig } = require('..')

const scriptPolicy = /(?:^|;\s*)script-src 'self'(?:;|$)/

describe('md-fileserver', function () {
  let agent

  beforeEach(function () {
    const token = appConfig.token()
    assert.ok(token, `got token ${token}`)
    agent = request.agent(setupApp())
    return agent.get(`/?session=${token}`).expect(function (res) {
      assert.equal(
        res.headers?.['set-cookie']?.[0],
        `session=${token}; httpOnly=true; path=/; sameSite=strict`
      )
    })
  })

  context('general', function () {
    before(function () {
      appConfig.set('confluencer', false)
    })

    it('should load md file', function () {
      return agent
        .get(filename2uri(resolve(__dirname, 'cheatsheet.md')))
        .expect('content-type', 'text/html; charset=utf-8')
        .expect('Content-Security-Policy', scriptPolicy)
        .expect(200, /Cheatsheet - Markdown Syntax with GFM<\/h1>/)
        .expect((res) => {
          assert.match(
            res.text,
            /<script type="module" src="\/static\/js\/index\.js"><\/script>/
          )
        })
    })

    it('should serve the browser modules as JavaScript', async function () {
      for (const name of ['index', 'reload', 'Interval', 'aTargetBlank']) {
        await request(setupApp())
          .get(`/static/js/${name}.js`)
          .expect('content-type', /^(application|text)\/javascript\b/)
          .expect(200)
      }
    })

    it('should disallow inline scripts on the config page', function () {
      return agent
        .get('/config')
        .expect('Content-Security-Policy', scriptPolicy)
        .expect(200)
    })

    it('should save Markdown options without disabling the config form', async function () {
      const previous = appConfig.config
      try {
        await agent
          .post('/config')
          .type('form')
          .send({ markdownItOptions: '1', markdownTypographer: 'on' })
          .expect(302)
        assert.deepStrictEqual(appConfig.get('markdownIt'), {
          html: false,
          linkify: false,
          typographer: true
        })
        const { text } = await agent.get('/config').expect(200)
        assert.match(text, /<form method="post" action="\/config">/)
        assert.match(text, /name="markdownTypographer"[^>]*\bchecked\b/)
        assert.doesNotMatch(text, /name="markdownHtml"[^>]*\bchecked\b/)
        await agent
          .post('/config')
          .type('form')
          .send({ markdownItOptions: '1', markdownHtml: 'on' })
          .expect(302)
        assert.strictEqual(appConfig.get('markdownIt').html, true)
      } finally {
        appConfig.config = previous
        appConfig.write()
      }
    })

    it('should redirect on missing extension', function () {
      return agent
        .get(filename2uri(resolve(__dirname, 'cheatsheet')))
        .expect('location', /cheatsheet\.md$/)
        .expect(302)
    })

    it('should load files with non-ascii chars', function () {
      // this may fail if confluence is configured
      return agent
        .get(filename2uri(resolve(__dirname, 'test.md', 'råndÖm.md')))
        .expect('content-type', 'text/html; charset=utf-8')
        .expect(200, /råndÖm<\/h1>/)
    })

    it('should serve plain text files without extension', function () {
      return agent
        .get(filename2uri(resolve(__dirname, '..', 'LICENSE')))
        .expect('content-type', 'text/plain')
        .expect(200, /License/)
    })

    it('should serve index', function () {
      return agent
        .get(filename2uri(resolve(__dirname)))
        .expect('content-type', 'text/html; charset=utf-8')
        .expect(200, />cheatsheet\.md</)
    })

    it('should serve index for folder with .md extension', function () {
      return agent
        .get(filename2uri(resolve(__dirname, 'test.md')))
        .expect('content-type', 'text/html; charset=utf-8')
        .expect(200, />test\.md</)
    })

    it('should redirect to homedir', function () {
      return agent.get('/').expect('location', homedir()).expect(302)
    })

    it('should load image', function () {
      return agent
        .get(filename2uri(resolve(__dirname, 'path_to', 'img.png')))
        .expect('content-type', 'image/png')
        .expect(200)
    })

    it('should preserve literal percent escapes and URL delimiters in filenames', async function () {
      const tmp = fs.mkdtempSync(resolve(__dirname, 'url-path-'))
      try {
        const dir = resolve(tmp, 'literal%20#')
        fs.mkdirSync(dir)
        fs.writeFileSync(resolve(dir, 'asset%20#.txt'), 'static asset')
        fs.writeFileSync(resolve(dir, 'notes.md'), '# Notes')

        const url = filename2uri(dir)
          .split('/')
          .map(encodeURIComponent)
          .join('/')
        const listing = await agent.get(url).expect(200)
        const link = listing.text.match(/href="([^"]+\/notes\.md)"/)
        assert.strictEqual(link?.[1], `${url}/notes.md`)
        await agent.get(link[1]).expect(200, /Notes<\/h1>/)
        await agent.get(`${url}/asset%2520%23.txt`).expect(200, 'static asset')
      } finally {
        fs.rmSync(tmp, { recursive: true, force: true })
      }
    })

    it('should return 404 on file not found', function () {
      return agent
        .get(filename2uri(resolve(__dirname, 'not-there.md')))
        .expect('Content-Security-Policy', scriptPolicy)
        .expect(404, /No document found../)
    })

    it('should reject with 403 if there is no session', function () {
      return request(setupApp())
        .get(filename2uri(resolve(__dirname, 'cheatsheet.md')))
        .expect('Content-Security-Policy', scriptPolicy)
        .expect(403, /Access forbidden/)
    })
  })

  context('confluencer', function () {
    const styleBlock = /<style>([\s\S]*?)<\/style>\n?/

    function expectConfluenceHtml(filename) {
      return agent
        .get(filename2uri(filename))
        .expect('content-type', 'text/html; charset=utf-8')
        .expect(({ text }) => {
          const css = text.match(styleBlock)?.[1] || ''
          assert.match(css, /:where\(\.markdown-body\) \.wysiwyg-macro\{/)
          assert.doesNotMatch(css, /@import|\burl\(/i)

          // The fixture's original CSS is transformed by the sanitizer.
          const expected = fs.readFileSync(filename + '.chtml', 'utf8')
          assert.strictEqual(
            text.replace(styleBlock, ''),
            expected.replace(styleBlock, '')
          )
        })
    }

    before(function () {
      appConfig.set('confluencer', true)
      appConfig.set('confluenceHtml', false)
    })
    after(function () {
      appConfig.set('confluencer', false)
      appConfig.set('confluenceHtml', false)
    })

    context('confluenceHtml=false', function () {
      it('should convert to html preview', function () {
        const filename = resolve(__dirname, 'test.md', 'confluencer.md')

        return agent
          .get(filename2uri(filename))
          .expect('content-type', 'text/html; charset=utf-8')
          .then((res) => {
            const html = filename + '.html'
            if (process.env.WRITE_FIXTURES) {
              fs.writeFileSync(html, res.text, 'utf8')
            }
            const expected = fs.readFileSync(html, 'utf8')
            assert.strictEqual(res.text, expected)
          })
      })

      it('should convert to confluence html with !confluence keyword', function () {
        return expectConfluenceHtml(
          resolve(__dirname, 'test.md', 'confluencer.key.md')
        )
      })
    })

    context('confluenceHtml=true', function () {
      before(() => {
        appConfig.set('confluenceHtml', true)
      })

      it('should convert to confluence html', function () {
        return expectConfluenceHtml(
          resolve(__dirname, 'test.md', 'confluencer.md')
        )
      })
    })
  })

  context('remote connection', function () {
    let server
    const port = 4004

    before(function () {
      server = start({ port, host: 'localhost' })
    })
    after(function () {
      server.close()
    })

    it('should reject remote connection', function () {
      const ips = Object.values(os.networkInterfaces()).reduce((a, c) => {
        c.forEach((i) => {
          if (!i.internal && i.family === 'IPv4') a.push(i.address)
        })
        return a
      }, [])

      const url = `http://${ips[0]}:${port}`
      return request(url)
        .get(filename2uri(resolve(__dirname, 'cheatsheet.md')))
        .catch((err) => {
          assert.strictEqual(err.code === 'ECONNRESET', true)
        })
    })
  })
})
