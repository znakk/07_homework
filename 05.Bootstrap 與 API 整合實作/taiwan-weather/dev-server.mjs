// 本機測試用伺服器（免安裝套件）：node dev-server.mjs
// Live Server 不會執行 api/ 裡的後端程式，所以用這支同時提供網頁與 /api/weather。
import http from 'node:http'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import weather from './api/weather.js'

const ROOT = path.dirname(fileURLToPath(import.meta.url))
const PORT = Number(process.env.PORT) || 3000
const PUBLIC = /^\/(index\.html|(css|js|data|images)\/.+)$/ // 只公開這些，.env 永遠讀不到
const TYPES = {
	'.html': 'text/html; charset=utf-8',
	'.css': 'text/css; charset=utf-8',
	'.js': 'text/javascript; charset=utf-8',
	'.json': 'application/json; charset=utf-8',
	'.png': 'image/png',
	'.jpg': 'image/jpeg',
	'.svg': 'image/svg+xml',
}

// 每次呼叫 API 都重讀 .env，所以填完金鑰存檔後，重新整理網頁就生效
async function loadEnv() {
	try {
		const text = await readFile(path.join(ROOT, '.env'), 'utf8')
		const match = text.match(/^\s*CWA_API_KEY\s*=(.*)$/m)
		if (match) process.env.CWA_API_KEY = match[1].trim().replace(/^(['"])(.*)\1$/, '$2')
	} catch {
		// 沒有 .env 就維持原本的環境變數
	}
}

const server = http.createServer(async (req, res) => {
	try {
		const url = new URL(req.url, `http://127.0.0.1:${PORT}`)
		if (url.pathname === '/api/weather') {
			await loadEnv()
			const reply = await weather.fetch(new Request(url, { method: req.method }))
			res.writeHead(reply.status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
			res.end(await reply.text())
			return
		}
		const name = path.posix.normalize(decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname))
		if (!PUBLIC.test(name) || name.includes('\\')) throw new Error('not found')
		const body = await readFile(path.join(ROOT, name))
		res.writeHead(200, { 'Content-Type': TYPES[path.extname(name)] || 'application/octet-stream', 'Cache-Control': 'no-cache' })
		res.end(body)
	} catch {
		res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
		res.end('404 找不到檔案')
	}
})

server.on('error', (err) => {
	console.error(err.code === 'EADDRINUSE' ? `連接埠 ${PORT} 已被使用，請先關掉另一個伺服器` : err.message)
	process.exit(1)
})
server.listen(PORT, '127.0.0.1', () => console.log(`氣象網站已啟動：http://127.0.0.1:${PORT}`))
