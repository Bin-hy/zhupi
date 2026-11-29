import { chromium } from 'playwright-core'

function required(name) {
  const value = process.env[name]
  if (!value) throw new Error(`missing env ${name}`)
  return value
}

const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const API = process.env.ANNOTATION_API || 'http://127.0.0.1:18090'
const SITE_KEY = required('SITE_KEY')
const ORIGIN = process.env.SITE_ORIGIN || 'http://127.0.0.1:15174'
const PAGE = process.env.PAGE || `${ORIGIN}/?siteKey=${SITE_KEY}&api=${API}`
const TOKEN_KEY = `zhupi:${API}:${SITE_KEY}`

const headers = {
  'Content-Type': 'application/json',
  'X-Site-Key': SITE_KEY,
  Origin: ORIGIN,
}

const login = async (name) => {
  const resp = await fetch(`${API}/api/v1/auth/dev/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  })
  const data = await resp.json()
  if (!data.token) throw new Error(`dev login failed: ${JSON.stringify(data)}`)
  return data
}

const user = await login('sdk-user')
const orphanResp = await fetch(`${API}/api/v1/annotations`, {
  method: 'POST',
  headers: { ...headers, Authorization: `Bearer ${user.token}` },
  body: JSON.stringify({
    pageKey: '/',
    pageTitle: 'demo',
    anchor: {
      type: 'element',
      selector: {
        css: 'main > figure:nth-of-type(9)',
        tag: 'figure',
        fingerprint: 'deadbeef',
        label: '不存在的图',
      },
    },
    content: '元素重锚定 E2E',
  }),
})
const orphan = await orphanResp.json()
if (!orphan.id) throw new Error(`create orphan failed: ${JSON.stringify(orphan)}`)

const listAnnotations = async () => {
  const resp = await fetch(`${API}/api/v1/annotations?page=${encodeURIComponent('/')}&limit=200`, {
    headers,
  })
  const data = await resp.json()
  return data.annotations || []
}

const browser = await chromium.launch({ executablePath: CHROME, headless: true })
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  page.on('console', (msg) => {
    if (msg.type() === 'error') console.log('[console.error]', msg.text())
  })
  page.on('pageerror', (err) => console.log('[pageerror]', err.message))
  page.on('dialog', (dialog) => dialog.accept('sdk-user'))

  await page.addInitScript(({ key, token }) => localStorage.setItem(key, token), {
    key: TOKEN_KEY,
    token: user.token,
  })
  await page.goto(PAGE, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('.fab', { timeout: 30000 })
  console.log('1) SDK 已加载')

  const selected = await page.evaluate(() => {
    const code = document.querySelector('pre code')
    if (!code) return null
    const walker = document.createTreeWalker(code, NodeFilter.SHOW_TEXT)
    let text = null
    let node = walker.nextNode()
    while (node) {
      if ((node.textContent || '').trim()) {
        text = node
        break
      }
      node = walker.nextNode()
    }
    if (!text) return null
    const range = document.createRange()
    range.setStart(text, 0)
    range.setEnd(text, Math.min('const cache = new Map'.length, text.data.length))
    const selection = window.getSelection()
    selection.removeAllRanges()
    selection.addRange(range)
    document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }))
    return range.toString()
  })
  if (!selected) throw new Error('未找到代码选区')
  await page.waitForSelector('.toolbar', { state: 'visible', timeout: 15000 })
  await page.click('.toolbar [data-action="annotate"]')
  await page.waitForSelector('.composer', { state: 'visible' })
  await page.fill('.composer textarea', '代码批注 E2E')
  await page.click('.composer .publish')
  await page.waitForSelector('pre mark.annot-mark', { timeout: 30000 })
  console.log('2) 代码批注创建并高亮')

  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.waitForSelector('.fab', { timeout: 30000 })
  await page.waitForSelector('pre mark.annot-mark', { timeout: 30000 })
  console.log('3) 刷新后代码高亮恢复')

  await page.locator('figure').click({ position: { x: 40, y: 30 } })
  await page.waitForSelector('.toolbar', { state: 'visible' })
  await page.locator('h1').click()
  await page.waitForSelector('.toolbar', { state: 'hidden' })
  console.log('3d) 点击空白关闭元素工具条')

  await page.click('.fab')
  await page.waitForSelector('.drawer', { state: 'visible' })
  await page.keyboard.press('/')
  await page.keyboard.press('e')
  if (!(await page.locator('.annot-element-focus').isHidden())) {
    throw new Error('输入框聚焦时不应进入元素导航')
  }
  await page.click('[data-action="close-drawer"]')
  await page.waitForSelector('.drawer', { state: 'hidden' })
  await page.locator('h1').click()
  console.log('3b) 输入框与抽屉打开时不触发元素导航')

  await page.keyboard.press('e')
  await page.waitForSelector('.annot-element-focus', { state: 'visible', timeout: 10000 })
  await page.keyboard.press('Escape')
  if (!(await page.locator('.annot-element-focus').isHidden())) {
    throw new Error('Esc 未退出元素导航')
  }
  console.log('3c) Esc 退出元素导航')

  await page.keyboard.press('e')
  await page.waitForSelector('.annot-element-focus', { state: 'visible', timeout: 10000 })
  const live = page.locator('[aria-live="polite"]')
  await page.waitForFunction(
    () => document.querySelector('.zhupi-host')?.shadowRoot?.querySelector('[aria-live="polite"]')?.textContent?.includes('元素批注'),
    null,
    { timeout: 10000 },
  )
  console.log('4) 键盘进入元素导航:', (await live.innerText()).trim())

  await page.keyboard.press('ArrowDown')
  await page.waitForFunction(
    () => document.querySelector('.zhupi-host')?.shadowRoot?.querySelector('[aria-live="polite"]')?.textContent?.includes('系统架构'),
    null,
    { timeout: 10000 },
  )
  console.log('5) 方向键切换到图注:', (await live.innerText()).trim())

  const overlap = async () =>
    page.evaluate(() => {
      const ring = document
        .querySelector('.zhupi-host')
        ?.shadowRoot?.querySelector('.annot-element-focus')
      const figure = document.querySelector('figure')
      if (!ring || !figure) return false
      const a = ring.getBoundingClientRect()
      const b = figure.getBoundingClientRect()
      return a.width > 0 && Math.abs(a.left - b.left) < 2 && Math.abs(a.top - b.top) < 2
    })
  await page.waitForTimeout(100)
  if (!(await overlap())) throw new Error('焦点框未覆盖目标元素')
  await page.setViewportSize({ width: 1100, height: 900 })
  await page.waitForTimeout(150)
  if (!(await overlap())) throw new Error('resize 后焦点框未覆盖目标元素')
  await page.setViewportSize({ width: 1280, height: 900 })
  console.log('5b) 焦点框与图注对齐且 resize 后保持')

  await page.keyboard.press('Enter')
  await page.waitForSelector('.composer', { state: 'visible', timeout: 10000 })
  await page.fill('.composer textarea', '键盘元素批注 E2E')
  await page.click('.composer .publish')
  await page.waitForSelector('.drawer', { state: 'visible', timeout: 30000 })
  await page.waitForSelector('.annot-overlay-pin', { state: 'visible', timeout: 30000 })
  console.log('6) Enter 创建元素批注并显示 pin')

  const pin = page.locator('.annot-overlay-pin').first()
  await pin.focus()
  const pinLabel = await pin.getAttribute('aria-label')
  if (!pinLabel) throw new Error('pin 缺少 aria-label')
  console.log('7) pin 可聚焦:', pinLabel)

  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.waitForSelector('.fab', { timeout: 30000 })
  await page.waitForSelector('.annot-overlay-pin', { state: 'visible', timeout: 30000 })
  console.log('8) 刷新后元素 pin 恢复')

  await page.click('.fab')
  await page.waitForSelector(`[data-card="${orphan.id}"] [data-action="relocate"]`, { timeout: 30000 })
  await page.click(`[data-card="${orphan.id}"] [data-action="relocate"]`)
  await page.waitForSelector('.relocate-banner', { state: 'visible' })
  await page.waitForSelector('.drawer', { state: 'hidden' })
  await page.locator('figure').click({ position: { x: 40, y: 30 } })
  await page.waitForSelector('.relocate-banner', { state: 'hidden', timeout: 30000 })
  await page.waitForSelector(`.annot-overlay-pin[data-annotation-id="${orphan.id}"]`, {
    state: 'visible',
    timeout: 30000,
  })
  console.log('9) 元素批注重定位成功')

  const list = await listAnnotations()
  const relocated = list.find((item) => item.id === orphan.id)
  if (!relocated || relocated.anchor?.selector?.fingerprint === 'deadbeef') {
    throw new Error(`anchor not updated: ${JSON.stringify(relocated)}`)
  }
  console.log('10) API 锚点已更新:', relocated.quoteExact)

  const limited = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  await limited.route('**/api/v1/site-config', async (route) => {
    const response = await route.fetch()
    const json = await response.json()
    json.capabilities = { ...json.capabilities, anchorTypes: ['text'] }
    await route.fulfill({ response, json })
  })
  await limited.goto(PAGE, { waitUntil: 'domcontentloaded' })
  await limited.waitForSelector('.fab', { timeout: 30000 })
  await limited.keyboard.press('e')
  await limited.waitForTimeout(150)
  if (!(await limited.locator('.annot-element-focus').isHidden())) {
    throw new Error('能力关闭时不应进入元素导航')
  }
  await limited.close()
  console.log('11) 关闭元素能力时 e 不进入元素导航')

  console.log('CODE/ELEMENT E2E PASS')
} finally {
  await browser.close()
}
