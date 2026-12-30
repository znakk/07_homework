// 後端程式（在伺服器執行，不會被下載到瀏覽器）
// 負責帶著金鑰去問中央氣象署，再把「只有氣象資料」的結果交還給前端。

const CWA_BASE = 'https://opendata.cwa.gov.tw/api/v1/rest/datastore/'

// 只允許這四種固定的資料集，前端不能指定任意網址
const DATASETS = {
	overview: { id: 'F-C0032-001', needCounty: false }, // 22 縣市今明 36 小時預報
	hourly: { id: 'F-D0047-089', needCounty: true }, // 未來 3 天逐時預報
	week: { id: 'F-D0047-091', needCounty: true }, // 未來 1 週預報
	stations: { id: 'O-A0003-001', needCounty: false }, // 氣象站即時觀測
}

const COUNTIES = [
	'基隆市', '臺北市', '新北市', '桃園市', '新竹市', '新竹縣', '苗栗縣', '臺中市',
	'彰化縣', '南投縣', '雲林縣', '嘉義市', '嘉義縣', '臺南市', '高雄市', '屏東縣',
	'宜蘭縣', '花蓮縣', '臺東縣', '澎湖縣', '金門縣', '連江縣',
]

function fail(status, code, message) {
	return Response.json({ code, message }, { status, headers: { 'Cache-Control': 'no-store' } })
}

export default {
	async fetch(request) {
		const { searchParams } = new URL(request.url)
		const name = searchParams.get('dataset') || ''
		const county = searchParams.get('county')

		if (request.method !== 'GET') return fail(405, 'BAD_METHOD', '只支援 GET')
		if (!Object.hasOwn(DATASETS, name)) return fail(400, 'BAD_DATASET', '沒有這個資料集')
		const dataset = DATASETS[name]
		if (dataset.needCounty && !COUNTIES.includes(county)) return fail(400, 'BAD_COUNTY', '縣市名稱不正確')

		const key = (process.env.CWA_API_KEY || '').trim()
		if (!key) return fail(503, 'NO_KEY', '尚未設定 CWA_API_KEY')

		const url = new URL(CWA_BASE + dataset.id)
		url.searchParams.set('Authorization', key)
		url.searchParams.set('format', 'JSON')
		if (dataset.needCounty) url.searchParams.set('LocationName', county)

		try {
			const res = await fetch(url, { signal: AbortSignal.timeout(12000) })
			if (res.status === 401 || res.status === 403) return fail(401, 'BAD_KEY', '氣象署不接受這組金鑰')
			if (!res.ok) return fail(502, 'UPSTREAM', `氣象署回應異常（${res.status}）`)
			const data = await res.json()
			// 快取 5 分鐘，避免每位訪客都重新消耗一次額度
			return Response.json(data, { headers: { 'Cache-Control': 'public, max-age=60, s-maxage=300' } })
		} catch (err) {
			console.error('[api/weather]', name, err.name) // 只記錯誤種類，不印出含金鑰的網址
			return fail(504, 'UPSTREAM', '連不到氣象署，請稍後再試')
		}
	},
}
