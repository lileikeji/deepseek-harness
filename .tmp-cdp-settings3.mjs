import puppeteer from 'file:///C:/Users/15294/.dsh/profiles/web/node_modules/puppeteer-core/lib/puppeteer/puppeteer-core.js'
import fs from 'node:fs'

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const OUT = 'E:/deepseek-harness/.tmp-cdp-settings3'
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
  const data = await page.evaluate(() => ({
    bodyText: (document.body.innerText || '').slice(0, 5000),
    dialogs: [...document.querySelectorAll('[role="dialog"]')].map((d) => ({
      text: (d.innerText || '').slice(0, 2500),
      buttons: [...d.querySelectorAll('button')].map((b) => (b.innerText || b.getAttribute('aria-label') || '').trim().slice(0, 60)),
    })),
    navButtons: [...document.querySelectorAll('[role="dialog"] nav button, [role="dialog"] [class*="navList"] button')].map((b) => ({
      text: (b.innerText || '').trim(),
      aria: b.getAttribute('aria-label') || '',
      current: b.getAttribute('aria-current'),
    })),
  }))
  fs.writeFileSync(`${OUT}/${label}.json`, JSON.stringify(data, null, 2), 'utf8')
  console.log(`=== ${label} ===`)
  console.log('dialogs:', JSON.stringify(data.dialogs, null, 1))
  console.log('nav:', JSON.stringify(data.navButtons, null, 1))
  console.log('body tail:', data.bodyText.slice(-600))
  await page.screenshot({ path: `${OUT}/${label}.png` })
}

try {
  await page.goto('http://127.0.0.1:3081/', { waitUntil: 'domcontentloaded', timeout: 30000 })
  await new Promise((r) => setTimeout(r, 9000))

  // Dismiss any onboarding.
  await page.evaluate(() => {
    const ends = [...document.querySelectorAll('button')].find((b) => /结束引导|稍后/.test((b.innerText || '') + (b.getAttribute('aria-label') || '')))
    if (ends) ends.click()
  })
  await new Promise((r) => setTimeout(r, 1500))

  const info = await page.evaluate(() => {
    const triggers = [...document.querySelectorAll('[aria-haspopup="dialog"]')].map((el) => ({
      tag: el.tagName,
      text: (el.innerText || '').trim(),
      aria: el.getAttribute('aria-label') || '',
      title: el.title || '',
      cls: (el.className || '').toString().slice(0, 120),
      html: el.outerHTML.slice(0, 300),
    }))
    return { triggers, hasRoot: !!document.getElementById('root'), rootKids: document.getElementById('root')?.childElementCount ?? -1 }
  })
  console.log('haspopup triggers:', JSON.stringify(info.triggers, null, 1))
  fs.writeFileSync(`${OUT}/triggers.json`, JSON.stringify(info, null, 2), 'utf8')

  if (!info.triggers.length) {
    // Fall back to any element whose text is the settings label.
    const byText = await page.evaluate(() => {
      const out = []
      const settingsLike = ['设置', 'Settings', '偏好', 'Preferences']
      for (const el of document.querySelectorAll('button, [role="button"], a')) {
        const t = ((el.innerText || '') + ' ' + (el.getAttribute('aria-label') || '') + ' ' + (el.title || '')).trim()
        if (settingsLike.includes(t)) out.push({ tag: el.tagName, text: t, cls: (el.className || '').toString().slice(0, 100), html: el.outerHTML.slice(0, 200) })
      }
      return out
    })
    console.log('by-text:', JSON.stringify(byText, null, 1))
  } else {
    await page.evaluate(() => {
      const t = document.querySelector('[aria-haspopup="dialog"]')
      t?.click()
    })
    await new Promise((r) => setTimeout(r, 3000))
    await dump('settings-open')
  }
} finally {
  fs.writeFileSync(`${OUT}/console.json`, JSON.stringify({ consoleLines, pageErrors, failedRequests }, null, 2), 'utf8')
  console.log('console lines:', consoleLines.length)
  console.log('page errors:', pageErrors.length, pageErrors.slice(0, 5))
  console.log('failed requests:', failedRequests.length, failedRequests.slice(0, 10))
  await browser.close()
}
