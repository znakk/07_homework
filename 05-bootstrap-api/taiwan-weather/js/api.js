// 資料層：Axios 請求、欄位整理、localStorage 存檔。畫面相關的事都不在這裡。

const API_URL = './api/weather'
const SETTINGS_KEY = 'taiwan-weather-settings'
const COUNTY_ORDER = [
	'基隆市', '臺北市', '新北市', '桃園市', '新竹市', '新竹縣', '苗栗縣', '臺中市',
	'彰化縣', '南投縣', '雲林縣', '嘉義市', '嘉義縣', '臺南市', '高雄市', '屏東縣',
	'宜蘭縣', '花蓮縣', '臺東縣', '澎湖縣', '金門縣', '連江縣',
]

// 各縣市的代表測站：避免選到公路測站、離島或高山，沒列到的就用海拔最低的一站
const MAIN_STATION = {
	基隆市: '基隆', 臺北市: '臺北', 新北市: '淡水', 桃園市: '桃園', 新竹縣: '新竹', 苗栗縣: '八甲', 臺中市: '臺中',
	彰化縣: '彰師大', 南投縣: '日月潭', 雲林縣: '雲林臺大', 嘉義市: '嘉義', 嘉義縣: '朴子農改', 臺南市: '臺南', 高雄市: '高雄',
	屏東縣: '屏東', 宜蘭縣: '宜蘭', 花蓮縣: '花蓮', 臺東縣: '臺東', 澎湖縣: '澎湖', 金門縣: '金門', 連江縣: '馬祖',
}

let demoSeed = null // 有值代表目前使用示範資料

// ---------- 小工具 ----------

function normalizeCounty(text) {
	return String(text).trim().replace(/台/g, '臺')
}

// 氣象署的時間有兩種寫法，統一成帶 +08:00 的時間
function parseTime(text) {
	if (!text) return null
	let iso = String(text).trim().replace(' ', 'T')
	if (!/(Z|[+-]\d\d:?\d\d)$/.test(iso)) iso += '+08:00'
	const date = new Date(iso)
	return Number.isNaN(date.getTime()) ? null : date
}

// 字串轉數字；空白、"-"、-99（氣象署的缺值代碼）都當成沒有資料
function toNumber(value) {
	if (value === null || value === undefined || String(value).trim() === '') return null
	const n = Number(value)
	return Number.isNaN(n) || n <= -90 ? null : n
}

function taipeiHour(date) {
	return Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Taipei', hour: '2-digit', hourCycle: 'h23' }).format(date))
}

function taipeiDay(date) {
	return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei' }).format(date) // 2026-12-23
}

function isNightTime(date) {
	const hour = taipeiHour(date)
	return hour >= 18 || hour < 6
}

// ---------- 請求 ----------

async function requestWeather(dataset, county) {
	if (demoSeed) return buildDemoResponse(demoSeed, dataset, county)
	const res = await axios.get(API_URL, { params: { dataset, county }, timeout: 15000 })
	return res.data
}

async function enableDemo() {
	const res = await axios.get('./data/demo.json')
	demoSeed = res.data.counties
}

function disableDemo() {
	demoSeed = null
}

async function getMapShapes() {
	const res = await axios.get('./data/taiwan-map.json')
	return res.data
}

// 22 縣市今明 36 小時預報 ➔ [{ name, periods: [{ start, end, weather, pop, min, max, comfort, night }] }]
async function getOverview() {
	const data = await requestWeather('overview')
	const locations = data?.records?.location ?? []
	return locations
		.map((loc) => {
			const pick = (key, i) => loc.weatherElement?.find((e) => e.elementName === key)?.time?.[i]
			const count = pick('Wx', 0) ? loc.weatherElement.find((e) => e.elementName === 'Wx').time.length : 0
			const periods = Array.from({ length: count }, (_, i) => {
				const start = parseTime(pick('Wx', i).startTime)
				return {
					start,
					end: parseTime(pick('Wx', i).endTime),
					weather: pick('Wx', i).parameter.parameterName,
					pop: toNumber(pick('PoP', i)?.parameter?.parameterName),
					min: toNumber(pick('MinT', i)?.parameter?.parameterName),
					max: toNumber(pick('MaxT', i)?.parameter?.parameterName),
					comfort: pick('CI', i)?.parameter?.parameterName ?? '',
					night: isNightTime(start),
				}
			})
			return { name: normalizeCounty(loc.locationName), periods }
		})
		.filter((c) => COUNTY_ORDER.includes(c.name) && c.periods.length > 0)
		.sort((a, b) => COUNTY_ORDER.indexOf(a.name) - COUNTY_ORDER.indexOf(b.name))
}

// 鄉鎮預報（F-D0047 系列）共用：取出某縣市的「因子名稱 ➔ 時間陣列」
function readForecastElements(data, county) {
	const list = (data?.records?.Locations ?? []).flatMap((g) => g.Location ?? [])
	const found = list.find((l) => normalizeCounty(l.LocationName) === county)
	const elements = {}
	for (const el of found?.WeatherElement ?? []) {
		elements[el.ElementName] = (el.Time ?? []).map((t) => ({
			start: parseTime(t.StartTime ?? t.DataTime),
			end: parseTime(t.EndTime),
			value: Object.assign({}, ...(t.ElementValue ?? [])),
		}))
	}
	return elements
}

// 找出某個時間點適用的那一筆：從後面往前找，才會拿到「最接近」而不是 3 小時內最早的一筆
function findSlot(list, time) {
	return (list ?? []).findLast((s) => s.start <= time && (s.end ? time < s.end : time - s.start < 3 * 3600e3))
}

// 未來 48 小時 ➔ [{ time, temp, feels, humidity, wind, windDir, pop, weather }]
async function getHourly(county) {
	const els = readForecastElements(await requestWeather('hourly', county), county)
	const now = Date.now()
	return (els['溫度'] ?? [])
		.filter((t) => t.start && t.start.getTime() > now - 3600e3 && t.start.getTime() <= now + 48 * 3600e3)
		.map((t) => ({
			time: t.start,
			temp: toNumber(t.value.Temperature),
			feels: toNumber(findSlot(els['體感溫度'], t.start)?.value.ApparentTemperature),
			humidity: toNumber(findSlot(els['相對濕度'], t.start)?.value.RelativeHumidity),
			wind: findSlot(els['風速'], t.start)?.value.WindSpeed ?? '',
			windDir: findSlot(els['風向'], t.start)?.value.WindDirection ?? '',
			pop: toNumber(findSlot(els['3小時降雨機率'], t.start)?.value.ProbabilityOfPrecipitation),
			weather: findSlot(els['天氣現象'], t.start)?.value.Weather ?? '',
		}))
		.filter((h) => h.temp !== null)
}

// 一週預報：把 12 小時一段的資料合併成「一天一筆」
async function getWeek(county) {
	const els = readForecastElements(await requestWeather('week', county), county)
	const days = new Map()
	for (const slot of els['天氣現象'] ?? []) {
		if (!slot.start) continue
		// 凌晨 00–06 點開始的時段屬於前一晚，不能算進新的一天
		const key = taipeiDay(new Date(slot.start.getTime() - 6 * 3600e3))
		const at = (name) => (els[name] ?? []).find((s) => s.start?.getTime() === slot.start.getTime())?.value ?? {}
		const part = {
			weather: slot.value.Weather ?? '',
			night: isNightTime(slot.start),
			min: toNumber(at('最低溫度').MinTemperature),
			max: toNumber(at('最高溫度').MaxTemperature),
			pop: toNumber(at('12小時降雨機率').ProbabilityOfPrecipitation),
			uv: toNumber(at('紫外線指數').UVIndex),
			text: at('天氣預報綜合描述').WeatherDescription ?? '',
		}
		if (!days.has(key)) days.set(key, [])
		days.get(key).push(part)
	}
	const edge = (parts, field, fn) => {
		const values = parts.map((p) => p[field]).filter((v) => v !== null)
		return values.length ? fn(...values) : null
	}
	return [...days].slice(0, 7).map(([day, parts]) => {
		const main = parts.find((p) => !p.night) ?? parts[0]
		return {
			date: new Date(`${day}T12:00:00+08:00`),
			weather: main.weather,
			night: main.night,
			text: main.text,
			min: edge(parts, 'min', Math.min),
			max: edge(parts, 'max', Math.max),
			pop: edge(parts, 'pop', Math.max),
			uv: edge(parts, 'uv', Math.max),
		}
	})
}

// 該縣市氣象站的即時觀測
async function getStations(county) {
	const data = await requestWeather('stations')
	return (data?.records?.Station ?? [])
		.filter((s) => normalizeCounty(s.GeoInfo?.CountyName ?? '') === county)
		.map((s) => {
			const w = s.WeatherElement ?? {}
			const weather = String(w.Weather ?? '')
			return {
				name: s.StationName,
				town: s.GeoInfo?.TownName ?? '',
				altitude: toNumber(s.GeoInfo?.StationAltitude) ?? 0,
				time: parseTime(s.ObsTime?.DateTime),
				weather: weather.startsWith('-99') ? '' : weather,
				temp: toNumber(w.AirTemperature),
				humidity: toNumber(w.RelativeHumidity),
				wind: toNumber(w.WindSpeed),
				rain: toNumber(w.Now?.Precipitation),
			}
		})
		.filter((s) => s.temp !== null)
		// 代表測站排第一，其餘由低海拔排到高海拔
		.sort((a, b) => (b.name === MAIN_STATION[county]) - (a.name === MAIN_STATION[county]) || a.altitude - b.altitude)
}

// ---------- 個人設定（localStorage） ----------

// 有存檔就用存檔；沒有存檔、存檔壞掉或缺欄位時，用 JSON 的預設值補上
async function loadSettings() {
	const res = await axios.get('./data/default-settings.json')
	const defaults = res.data
	try {
		const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY))
		if (!saved || !Array.isArray(saved.counties)) return defaults
		return {
			counties: [...new Set(saved.counties)].filter((c) => COUNTY_ORDER.includes(c)),
			rainAlert: Number.isFinite(saved.rainAlert) ? saved.rainAlert : defaults.rainAlert,
			coldAlert: Number.isFinite(saved.coldAlert) ? saved.coldAlert : defaults.coldAlert,
		}
	} catch {
		return defaults
	}
}

function saveSettings(settings) {
	try {
		localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings))
	} catch (err) {
		console.error('設定無法存檔', err)
	}
}
