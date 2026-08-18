import puppeteer from 'file:///C:/Users/15294/.dsh/profiles/web/node_modules/puppeteer-core/lib/puppeteer/puppeteer-core.js'
import fs from 'node:fs'

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const OUT = 'E:/deepseek-harness/.tmp-cdp-settings'
fs.mkdirSync(OUT, { recursive: true })

const browser = await puppeteer.launch({
  executablePath: EDGE,
  headless: true,
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--window-size=1440,900'],
  defaultViewport: { width: 1440, height: 900 },
})

const page = await browser.newPage()
const consoleLines = []
const pageErrors = []
const failedRequests = []
page.on('console', (msg) => consoleLines.push(`[${msg.type()}] ${msg.text()}`))
page.on('pageerror', (err) => pageErrors.push(String(err && err.stack ? err.stack : err)))
page.on('requestfailed', (req) => failedRequests.push(`${req.method()} ${req.url()} :: ${req.failure()?.errorText}`))

async function snap(name) {
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: false })
}

async function dump(label) {
  const data = await page.evaluate(() => {
    const byRole = (role) => [...document.querySelectorAll(`[role="${role}"]`)].map((el) => ({
      text: (el.innerText || '').trim().slice(0, 80),
      aria: el.getAttribute('aria-label') || '',
      sel: `${el.tagName.toLowerCase()}[role="${role}"]`,
    }))
    return {
      title: document.title,
      url: location.href,
      bodyText: (document.body.innerText || '').slice(0, 3000),
      buttons: [...document.querySelectorAll('button')].map((b) => (b.innerText || b.getAttribute('aria-label') || '').trim().slice(0, 60)).filter(Boolean).slice(0, 120),
      dialogs: [...document.querySelectorAll('[role="dialog"]')].map((d) => (d.innerText || '').slice(0, 800)),
      tabs: byRole('tab'),
      navs: byRole('navigation'),
    }
  })
  fs.writeFileSync(`${OUT}/${label}.json`, JSON.stringify(data, null, 2))
  console.log(`=== ${label} ===`)
  console.log('title:', data.title)
  console.log('url:', data.url)
  console.log('buttons:', JSON.stringify(data.buttons, null, 1))
  console.log('dialogs:', JSON.stringify(data.dialogs, null, 1))
  console.log('tabs:', JSON.stringify(data.tabs, null, 1))
  console.log('bodyText:', data.bodyText.slice(0, 1200))
}

try {
  await page.goto('http://127.0.0.1:3081/', { waitUntil: 'domcontentloaded', timeout: 30000 })
  await new Promise((r) => setTimeout(r, 8000))
  await dump('home')
  await snap('home')

  // Find the settings trigger (aria-label or text 设置).
  const clicked = await page.evaluate(() => {
    const candidates = [...document.querySelectorAll('button')].filter((b) => {
      const t = (b.innerText || '') + ' ' + (b.getAttribute('aria-label') || '') + ' ' + (b.title || '')
      return t.includes('设置') || t.includes('Settings')
    })
    if (candidates.length) {
      candidates[0].click()
      return candidates.length
    }
    return 0
  })
  console.log('settings trigger candidates clicked:', clicked)
  await new Promise((r) => setTimeout(r, 2500))
  await dump('settings-open')
  await snap('settings-open')

  // Enumerate settings nav rows (dialog buttons / section nav).
  const navRows = await page.evaluate(() => {
    const dialog = document.querySelector('[role="dialog"]')
    const root = dialog || document.body
    return [...root.querySelectorAll('button')]
      .map((b) => ({ text: (b.innerText || '').trim(), aria: b.getAttribute('aria-label') || '' }))
      .filter((x) => x.text || x.aria)
      .slice(0, 80)
  })
  fs.writeFileSync(`${OUT}/nav-rows.json`, JSON.stringify(navRows, null, 2))
  console.log('nav rows:', JSON.stringify(navRows, null, 1))

  const interesting = navRows.filter((r) => /插件|微信|WeChat|远程|SSH|扩展/.test(r.text + r.aria))
  console.log('interesting:', JSON.stringify(interesting, null, 1))

  // Click the second-to-last nav row if present.
  const last = navRows[navRows.length - 1]
  const secondLast = navRows[navRows.length - 2]
  const target = secondLast || last
  if (target) {
    const ok = await page.evaluate((text) => {
      const dialog = document.querySelector('[role="dialog"]')
      const root = dialog || document.body
      const btn = [...root.querySelectorAll('button')].find((b) => (b.innerText || '').trim() === text)
      if (btn) { btn.click(); return true }
      return false
    }, target.text)
    console.log('clicked second-to-last:', target.text, ok)
    await new Promise((r) => setTimeout(r, 2500))
    await dump('second-last-panel')
    await snap('second-last-panel')
  }
} finally {
  fs.writeFileSync(`${OUT}/console.json`, JSON.stringify({ consoleLines, pageErrors, failedRequests }, null, 2))
  console.log('console lines:', consoleLines.length)
  console.log('page errors:', pageErrors.length, pageErrors.slice(0, 5))
  console.log('failed requests:', failedRequests.length, failedRequests.slice(0, 10))
  await browser.close()
}
