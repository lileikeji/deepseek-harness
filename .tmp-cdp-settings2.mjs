import puppeteer from 'file:///C:/Users/15294/.dsh/profiles/web/node_modules/puppeteer-core/lib/puppeteer/puppeteer-core.js'
import fs from 'node:fs'

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const OUT = 'E:/deepseek-harness/.tmp-cdp-settings2'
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

async function dumpAllButtons(label) {
  const data = await page.evaluate(() => {
    return [...document.querySelectorAll('button')].map((b) => ({
      text: (b.innerText || '').trim(),
      aria: b.getAttribute('aria-label') || '',
      title: b.title || '',
      cls: (b.className || '').toString().slice(0, 80),
    })).filter((x) => x.text || x.aria || x.title)
  })
  fs.writeFileSync(`${OUT}/${label}-buttons.json`, JSON.stringify(data, null, 2))
  return data
}

async function dump(label) {
  const data = await page.evaluate(() => {
    return {
      title: document.title,
      url: location.href,
      bodyText: (document.body.innerText || '').slice(0, 4000),
      dialogs: [...document.querySelectorAll('[role="dialog"]')].map((d) => (d.innerText || '').slice(0, 1500)),
    }
  })
  fs.writeFileSync(`${OUT}/${label}.json`, JSON.stringify(data, null, 2))
  console.log(`=== ${label} ===`)
  console.log('body:', data.bodyText.slice(0, 800))
  console.log('dialogs:', JSON.stringify(data.dialogs, null, 1))
  await page.screenshot({ path: `${OUT}/${label}.png` })
}

try {
  await page.goto('http://127.0.0.1:3081/', { waitUntil: 'domcontentloaded', timeout: 30000 })
  await new Promise((r) => setTimeout(r, 8000))

  // Dismiss onboarding if visible.
  await page.evaluate(() => {
    const ends = [...document.querySelectorAll('button')].find((b) => /结束引导|稍后/.test((b.innerText || '') + (b.getAttribute('aria-label') || '')))
    if (ends) ends.click()
  })
  await new Promise((r) => setTimeout(r, 1500))
  await dump('after-dismiss-tour')

  const buttons = await dumpAllButtons('pre-settings')
  console.log('pre-settings button count:', buttons.length)
  console.log('settings-like:', JSON.stringify(buttons.filter((b) => /设置|Settings|settings/.test(b.text + b.aria + b.title)), null, 1))

  // Click settings trigger: prefer exact aria/text 设置.
  const clicked = await page.evaluate(() => {
    const all = [...document.querySelectorAll('button')]
    const exact = all.find((b) => {
      const t = ((b.innerText || '') + ' ' + (b.getAttribute('aria-label') || '') + ' ' + (b.title || '')).trim()
      return t === '设置' || t === 'Settings'
    })
    const contains = exact || all.find((b) => {
      const t = ((b.innerText || '') + ' ' + (b.getAttribute('aria-label') || '') + ' ' + (b.title || '')).trim()
      return /^设置|^Settings|打开设置/.test(t)
    })
    if (contains) { contains.click(); return (contains.innerText || contains.getAttribute('aria-label') || contains.title || '').trim() }
    return ''
  })
  console.log('settings trigger clicked:', JSON.stringify(clicked))
  await new Promise((r) => setTimeout(r, 3000))
  await dump('settings-open')
  await dumpAllButtons('settings-buttons')
} finally {
  fs.writeFileSync(`${OUT}/console.json`, JSON.stringify({ consoleLines, pageErrors, failedRequests }, null, 2))
  console.log('console lines:', consoleLines.length)
  console.log('page errors:', pageErrors.length, pageErrors.slice(0, 5))
  console.log('failed requests:', failedRequests.length, failedRequests.slice(0, 10))
  await browser.close()
}
