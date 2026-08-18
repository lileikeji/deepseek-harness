import puppeteer from 'file:///C:/Users/15294/.dsh/profiles/web/node_modules/puppeteer-core/lib/puppeteer/puppeteer-core.js'
import fs from 'node:fs'

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const OUT = 'E:/deepseek-harness/.tmp-cdp-settings4'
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

async function dump(label) {
  const data = await page.evaluate(() => {
    const dialog = document.querySelector('[role="dialog"]')
    return {
      dialogText: (dialog ? dialog.innerText : '').slice(0, 6000),
      tabs: [...(dialog || document).querySelectorAll('[role="tab"]')].map((t) => ({
        text: (t.innerText || '').trim(),
        selected: t.getAttribute('aria-selected'),
      })),
      panelButtons: [...(dialog || document).querySelectorAll('button')].map((b) => (b.innerText || b.getAttribute('aria-label') || '').trim().slice(0, 80)).filter(Boolean).slice(0, 60),
    }
  })
  fs.writeFileSync(`${OUT}/${label}.json`, JSON.stringify(data, null, 2), 'utf8')
  console.log(`=== ${label} ===`)
  console.log('tabs:', JSON.stringify(data.tabs, null, 1))
  console.log('panelButtons:', JSON.stringify(data.panelButtons, null, 1))
  console.log('dialogText:', data.dialogText)
  await page.screenshot({ path: `${OUT}/${label}.png` })
}

try {
  await page.goto('http://127.0.0.1:3081/', { waitUntil: 'domcontentloaded', timeout: 30000 })
  await new Promise((r) => setTimeout(r, 9000))
  await page.evaluate(() => {
    const ends = [...document.querySelectorAll('button')].find((b) => /结束引导|稍后/.test((b.innerText || '') + (b.getAttribute('aria-label') || '')))
    if (ends) ends.click()
  })
  await new Promise((r) => setTimeout(r, 1500))
  await page.evaluate(() => document.querySelector('[aria-haspopup="dialog"]')?.click())
  await new Promise((r) => setTimeout(r, 3000))
  await dump('settings-open')

  // Click the LAST nav button whose label is 插件 (the second-to-last overall row).
  const clicked = await page.evaluate(() => {
    const navBtns = [...document.querySelectorAll('[role="dialog"] nav button')]
    const matches = navBtns.filter((b) => (b.innerText || '').trim() === '插件')
    const target = matches[matches.length - 1]
    if (target) { target.click(); return matches.length }
    return 0
  })
  console.log('plugins nav matches clicked (last):', clicked)
  await new Promise((r) => setTimeout(r, 4000))
  await dump('plugins-panel')

  // Also try the first plugins row for comparison.
  const clickedFirst = await page.evaluate(() => {
    const navBtns = [...document.querySelectorAll('[role="dialog"] nav button')]
    const matches = navBtns.filter((b) => (b.innerText || '').trim() === '插件')
    if (matches[0]) { matches[0].click(); return true }
    return false
  })
  console.log('clicked first plugins row:', clickedFirst)
  await new Promise((r) => setTimeout(r, 3000))
  await dump('plugins-panel-first')
} finally {
  fs.writeFileSync(`${OUT}/console.json`, JSON.stringify({ consoleLines, pageErrors, failedRequests }, null, 2), 'utf8')
  console.log('console lines:', consoleLines.length)
  console.log('page errors:', pageErrors.length)
  console.log('page error texts:', pageErrors.slice(0, 3))
  console.log('failed requests:', failedRequests.length, failedRequests.slice(0, 10))
  await browser.close()
}
