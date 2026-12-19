// scripts/run-browser-tests.mjs
// Tarayıcı içi test paketini (phase5a-test.html) başsız Edge/Chrome ile otomatik çalıştırır.
// Ek bağımlılık YOK: Vite'ın kendi geliştirme sunucusu + Chrome DevTools Protocol (yerleşik WebSocket).
// Kullanım: npm test   (isteğe bağlı: BROWSER_PATH=... ile tarayıcı yolu verilebilir)

import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { createServer } from 'vite'

const TIMEOUT_MS = 180_000
const step = (msg) => process.stderr.write(`[test-runner] ${msg}\n`)

const BROWSER_CANDIDATES = [
  process.env.BROWSER_PATH,
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean)

function findBrowser() {
  const found = BROWSER_CANDIDATES.find((p) => existsSync(p))
  if (!found) throw new Error('Chromium tabanlı tarayıcı bulunamadı. BROWSER_PATH ortam değişkenini ayarlayın.')
  return found
}

async function waitForDevToolsPort(profileDir) {
  const file = join(profileDir, 'DevToolsActivePort')
  for (let i = 0; i < 100; i++) {
    if (existsSync(file)) {
      const [port] = readFileSync(file, 'utf8').split('\n')
      if (port) return Number(port)
    }
    await sleep(200)
  }
  throw new Error('Tarayıcı DevTools portu açılmadı.')
}

function connectCdp(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl)
    let nextId = 1
    const pending = new Map()
    ws.onopen = () =>
      resolve({
        send(method, params = {}) {
          const id = nextId++
          ws.send(JSON.stringify({ id, method, params }))
          return new Promise((res, rej) => pending.set(id, { res, rej }))
        },
        close: () => ws.close(),
      })
    ws.onerror = (e) => reject(e)
    ws.onmessage = (event) => {
      const msg = JSON.parse(event.data)
      if (msg.method === 'Runtime.exceptionThrown') {
        const ex = msg.params?.exceptionDetails
        step(`JS Hatası: ${ex?.text || ''} ${ex?.exception?.description || ''}`)
      }
      if (msg.id && pending.has(msg.id)) {
        const { res, rej } = pending.get(msg.id)
        pending.delete(msg.id)
        if (msg.error) rej(new Error(msg.error.message))
        else res(msg.result)
      }
    }
  })
}

async function main() {
  const server = await createServer({ logLevel: 'error', server: { port: 5199, strictPort: false } })
  await server.listen()
  const baseUrl = server.resolvedUrls.local[0]
  const testUrl = new URL('phase5a-test.html?autorun=1', baseUrl).href
  step(`Vite sunucusu hazır: ${testUrl}`)

  const profileDir = mkdtempSync(join(tmpdir(), 'progress-test-profile-'))
  const browser = spawn(
    findBrowser(),
    [
      '--headless=new',
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      '--remote-debugging-port=0',
      `--user-data-dir=${profileDir}`,
      testUrl,
    ],
    { stdio: 'ignore' }
  )

  let exitCode = 1
  let cdp = null
  try {
    const port = await waitForDevToolsPort(profileDir)
    step(`Tarayıcı DevTools portu: ${port}`)
    let pageTarget = null
    for (let i = 0; i < 50 && !pageTarget; i++) {
      const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
      pageTarget = targets.find((t) => t.type === 'page' && t.url.includes('phase5a-test.html'))
      if (!pageTarget) await sleep(200)
    }
    if (!pageTarget) throw new Error('Test sayfası açılamadı.')

    cdp = await connectCdp(pageTarget.webSocketDebuggerUrl)
    await cdp.send('Runtime.enable')
    await cdp.send('Log.enable')
    step('Test sayfasına bağlanıldı, sonuç bekleniyor…')
    const started = Date.now()
    let result = null
    let lastHeartbeat = 0
    while (Date.now() - started < TIMEOUT_MS) {
      const evaluation = await cdp.send('Runtime.evaluate', {
        expression: 'JSON.stringify({ ready: document.readyState, href: location.href, status: document.getElementById("status")?.textContent, outLen: document.getElementById("output")?.textContent?.length, res: window.__PROGRESS_TEST_RESULT__ || null })',
        returnByValue: true,
      })
      if (evaluation.result?.value) {
        const snap = JSON.parse(evaluation.result.value)
        if (snap.res) {
          result = snap.res
          break
        }
        if (Date.now() - lastHeartbeat > 5000) {
          step(`Durum: ready=${snap.ready}, status=${snap.status}, outLen=${snap.outLen}`)
          lastHeartbeat = Date.now()
        }
      }
      await sleep(500)
    }
    if (!result) throw new Error(`Testler ${TIMEOUT_MS / 1000} saniye içinde tamamlanmadı.`)

    console.log(result.log)
    console.log(`\nSONUÇ: ${result.total} test | ${result.passed} PASS | ${result.failed} FAIL`)
    exitCode = result.failed === 0 && result.total > 0 && !result.fatal ? 0 : 1
  } catch (err) {
    console.error('Test çalıştırıcı hatası:', err?.message || err)
  } finally {
    try {
      await cdp?.send('Browser.close')
    } catch {
      // Tarayıcı zaten kapanmış olabilir.
    }
    cdp?.close()
    browser.kill()
    await server.close()
    await sleep(500)
    try {
      rmSync(profileDir, { recursive: true, force: true })
    } catch {
      // Geçici profil klasörü kilitliyse yoksay.
    }
  }
  process.exit(exitCode)
}

main()
