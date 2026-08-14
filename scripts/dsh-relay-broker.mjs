import { createHash, randomInt, timingSafeEqual } from 'node:crypto'
import { createServer, request as httpRequest } from 'node:http'
import { connect } from 'node:net'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

const listenHost = process.env.DSH_RELAY_HOST ?? '127.0.0.1'
const listenPort = Number(process.env.DSH_RELAY_PORT ?? '39100')
const publicHost = process.env.DSH_RELAY_PUBLIC_HOST ?? 'ds.huiliyill.cn'
const joinToken = process.env.DSH_RELAY_JOIN_TOKEN ?? ''
const registryPath = process.env.DSH_RELAY_REGISTRY ?? '/var/lib/dsh-relay-broker/hosts.json'
const portFirst = Number(process.env.DSH_RELAY_PORT_FIRST ?? '41000')
const portLast = Number(process.env.DSH_RELAY_PORT_LAST ?? '41999')

if (joinToken.length < 32) throw new Error('DSH_RELAY_JOIN_TOKEN must be configured')

let registry = await loadRegistry()
let writeQueue = Promise.resolve()

function hash(value) {
  return createHash('sha256').update(value).digest('hex')
}

function tokenMatches(value) {
  const actual = Buffer.from(hash(value ?? ''), 'hex')
  const expected = Buffer.from(hash(joinToken), 'hex')
  return timingSafeEqual(actual, expected)
}

async function loadRegistry() {
  try {
    const parsed = JSON.parse(await readFile(registryPath, 'utf8'))
    return parsed !== null && typeof parsed === 'object' && parsed.hosts !== null && typeof parsed.hosts === 'object'
      ? parsed
      : { hosts: {} }
  } catch (error) {
    if (error?.code === 'ENOENT') return { hosts: {} }
    throw error
  }
}

function saveRegistry() {
  writeQueue = writeQueue.then(async () => {
    await mkdir(dirname(registryPath), { recursive: true })
    const temp = `${registryPath}.tmp`
    await writeFile(temp, `${JSON.stringify(registry, null, 2)}\n`, { mode: 0o600 })
    await rename(temp, registryPath)
  })
  return writeQueue
}

function validHostId(value) {
  return typeof value === 'string' && /^[a-f0-9]{32}$/.test(value)
}

function validSecret(value) {
  return typeof value === 'string' && /^[a-f0-9]{48,128}$/.test(value)
}

function pickPort() {
  const used = new Set(Object.values(registry.hosts).map(entry => entry.port))
  const capacity = portLast - portFirst + 1
  for (let offset = 0; offset < capacity; offset += 1) {
    const port = portFirst + ((randomInt(capacity) + offset) % capacity)
    if (!used.has(port)) return port
  }
  throw new Error('relay port capacity exhausted')
}

function json(res, status, value) {
  const body = JSON.stringify(value)
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  res.end(body)
}

async function bodyJson(req) {
  const chunks = []
  let bytes = 0
  for await (const chunk of req) {
    bytes += chunk.length
    if (bytes > 8192) throw new Error('request too large')
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

function relayTarget(pathname) {
  const match = /^\/r\/([a-f0-9]{32})(\/.*)?$/.exec(pathname)
  if (match === null) return undefined
  const entry = registry.hosts[match[1]]
  if (entry === undefined) return undefined
  return { port: entry.port, path: match[2] ?? '/' }
}

function proxy(req, res, target) {
  const upstream = httpRequest({
    host: '127.0.0.1',
    port: target.port,
    method: req.method,
    path: `${target.path}${new URL(req.url, 'http://relay').search}`,
    headers: { ...req.headers, host: publicHost, connection: req.headers.connection ?? 'keep-alive' },
  }, upstreamRes => {
    res.writeHead(upstreamRes.statusCode ?? 502, upstreamRes.headers)
    upstreamRes.pipe(res)
  })
  upstream.on('error', () => json(res, 502, { ok: false, code: 'host-offline' }))
  req.pipe(upstream)
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://relay')
  if (req.method === 'POST' && url.pathname === '/register') {
    const authorization = req.headers.authorization ?? ''
    if (!authorization.startsWith('Bearer ') || !tokenMatches(authorization.slice(7))) {
      json(res, 401, { ok: false, code: 'unauthorized' })
      return
    }
    try {
      const payload = await bodyJson(req)
      if (!validHostId(payload.hostId) || !validSecret(payload.deviceSecret)) {
        json(res, 400, { ok: false, code: 'invalid-registration' })
        return
      }
      const existing = registry.hosts[payload.hostId]
      const secretHash = hash(payload.deviceSecret)
      if (existing !== undefined && !timingSafeEqual(Buffer.from(existing.secretHash, 'hex'), Buffer.from(secretHash, 'hex'))) {
        json(res, 403, { ok: false, code: 'host-secret-mismatch' })
        return
      }
      const entry = existing ?? { port: pickPort(), secretHash, createdAt: new Date().toISOString() }
      registry.hosts[payload.hostId] = { ...entry, lastRegisteredAt: new Date().toISOString() }
      await saveRegistry()
      json(res, 200, { ok: true, port: entry.port, publicBaseUrl: `https://${publicHost}/r/${payload.hostId}` })
    } catch {
      json(res, 400, { ok: false, code: 'invalid-request' })
    }
    return
  }
  const target = relayTarget(url.pathname)
  if (target === undefined) {
    json(res, 404, { ok: false, code: 'unknown-host' })
    return
  }
  proxy(req, res, target)
})

server.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url ?? '/', 'http://relay')
  const target = relayTarget(url.pathname)
  if (target === undefined) {
    socket.end('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n')
    return
  }
  const upstream = connect(target.port, '127.0.0.1')
  upstream.once('connect', () => {
    const lines = [`${req.method} ${target.path}${url.search} HTTP/${req.httpVersion}`, `Host: ${publicHost}`]
    for (let index = 0; index < req.rawHeaders.length; index += 2) {
      if (req.rawHeaders[index].toLowerCase() !== 'host') lines.push(`${req.rawHeaders[index]}: ${req.rawHeaders[index + 1]}`)
    }
    upstream.write(`${lines.join('\r\n')}\r\n\r\n`)
    if (head.length > 0) upstream.write(head)
    socket.pipe(upstream).pipe(socket)
  })
  upstream.once('error', () => socket.destroy())
})

server.listen(listenPort, listenHost, () => {
  console.log(`dsh relay broker listening on ${listenHost}:${listenPort}`)
})
