// 縣市深入分析（Modal）：即時觀測、生活建議、48 小時圖表、一週預報、測站比較。

const detailBodyEl = document.querySelector('#detailBody')
const detailModalEl = document.querySelector('#detailModal')
let detailCounty = null
let detailHours = []

function section(title, id) {
	const body = el('div', '')
	body.id = id
	return el('section', 'detail-section', [el('h3', '', title), body])
}

function openDetail(county) {
	detailCounty = county.name
	detailHours = []
	document.querySelector('#detailTitle').textContent = `${county.name}氣象分析`
	detailBodyEl.replaceChildren(detailHero(county), section('出門前先看', 'dAdvice'), section('未來 48 小時', 'dHourly'), section('未來一週', 'dWeek'), section('各地測站現況', 'dStations'))
	for (const id of ['dAdvice', 'dHourly', 'dWeek', 'dStations']) setDetail(id, loadingBlock('載入中…'))
	bootstrap.Modal.getOrCreateInstance(detailModalEl).show()
	loadDetail(county.name)
}

function setDetail(id, ...nodes) {
	document.querySelector(`#${id}`)?.replaceChildren(...nodes)
}

// 三份資料同時抓；其中一份失敗，其他兩份仍正常顯示
async function loadDetail(name) {
	const [hourly, week, stations] = await Promise.allSettled([getHourly(name), getWeek(name), getStations(name)])
	if (detailCounty !== name) return // 使用者已經切到別的縣市，丟掉舊結果

	const show = (result, id, render) => {
		if (result.status === 'rejected') {
			console.error(id, result.reason?.message)
			setDetail(id, errorBlock(describeError(result.reason), [actionButton('btn btn-sm btn-danger', '重試', 'retry-detail')]))
		} else if (result.value.length === 0) setDetail(id, emptyBlock('查無資料'))
		else render(result.value)
	}
	show(hourly, 'dHourly', renderHourly)
	show(hourly, 'dAdvice', (hours) => renderAdvice(hours, week.status === 'fulfilled' ? week.value : []))
	show(week, 'dWeek', renderWeek)
	show(stations, 'dStations', (list) => {
		renderStations(list)
		renderObservation(list[0])
	})
}

function detailHero(county) {
	const p = county.periods[0]
	const obs = el('div', 'hero-obs')
	obs.id = 'dObs'
	return el('div', 'detail-hero', [
		createWeatherIcon(p.weather, p.night, 120),
		el('div', '', [el('div', 'hero-period', periodLabel(p)), el('div', 'hero-temp', showRange(p.min, p.max)), el('div', '', `${p.weather}，降雨機率 ${showNumber(p.pop, '%')}${p.comfort ? `，${p.comfort}` : ''}`)]),
		obs,
	])
}

function renderObservation(s) {
	const item = (label, value) => el('div', '', [el('dt', '', label), el('dd', '', value)])
	const time = s.time ? formatTime(s.time, { hour: '2-digit', minute: '2-digit' }) : ''
	setDetail('dObs', el('div', 'hero-period', `${s.name}測站 ${time} 實測`), el('dl', 'obs-list', [item('氣溫', showNumber(s.temp, '°')), item('濕度', showNumber(s.humidity, '%')), item('風速', showNumber(s.wind, ' m/s')), item('今日雨量', showNumber(s.rain, ' mm'))]))
}

// 把資料轉成「可以拿來做決定」的資訊
function buildAdvice(hours, week) {
	const day = hours.slice(0, 24)
	const hourText = (h) => formatTime(h.time, { weekday: 'short', hour: '2-digit' })
	const advice = []

	const rainy = day.filter((h) => h.pop !== null)
	if (rainy.length) {
		const peak = rainy.reduce((a, b) => (b.pop > a.pop ? b : a))
		advice.push(peak.pop >= 30
			? ['umbrella-fill', peak.pop >= 60 ? '帶傘' : '備雨具', `24 小時內降雨機率最高 ${peak.pop}%，約在${hourText(peak)}。`]
			: ['umbrella', '不用帶傘', `24 小時內降雨機率最高只有 ${peak.pop}%。`])
	}

	const felt = day.map((h) => h.feels ?? h.temp)
	const min = Math.min(...felt)
	const max = Math.max(...felt)
	const wear = max >= 33 ? '短袖，注意防曬補水' : min >= 24 ? '短袖' : min >= 19 ? '薄長袖' : min >= 14 ? '長袖加外套' : '厚外套'
	advice.push(['person-standing', wear, `體感 ${min}–${max}°${max - min >= 8 ? '，溫差大，用洋蔥式穿法' : ''}。`])

	const good = day.filter((h) => {
		const hour = taipeiHour(h.time)
		const feel = h.feels ?? h.temp
		return hour >= 6 && hour <= 18 && h.pop !== null && h.pop <= 30 && feel >= 16 && feel <= 31
	})
	advice.push(good.length
		? ['bicycle', '適合戶外', `白天有 ${good.length} 個小時不易下雨、體感舒適，最早從${hourText(good[0])}開始。`]
		: ['house-door', '以室內為主', '24 小時內的白天，沒有同時不易下雨又體感舒適的時段。'])

	const temps = week.filter((d) => d.min !== null && d.max !== null)
	if (temps.length > 1) {
		const cold = temps.reduce((a, b) => (b.min < a.min ? b : a))
		const warm = temps.reduce((a, b) => (b.max > a.max ? b : a))
		const dayText = (d) => formatTime(d.date, { weekday: 'long' })
		advice.push(['graph-up', '一週走勢', `${dayText(warm)}最暖 ${warm.max}°，${dayText(cold)}最冷 ${cold.min}°。`])
	}
	return advice
}

function renderAdvice(hours, week) {
	const items = buildAdvice(hours, week).map(([icon, title, text]) => el('div', 'col-12 col-sm-6 col-xl-3', [el('div', 'advice', [iconEl(icon), el('div', '', [el('strong', '', title), el('p', '', text)])])]))
	setDetail('dAdvice', el('div', 'row g-3', items))
}

function renderHourly(hours) {
	detailHours = hours
	const box = el('div', 'chart-box')
	const head = el('tr', '', ['時間', '天氣', '氣溫', '體感', '濕度', '風', '降雨'].map((t) => el('th', '', t)))
	const rows = hours.map((h) => el('tr', '', [formatTime(h.time, { month: 'numeric', day: 'numeric', hour: '2-digit' }), h.weather, showNumber(h.temp, '°'), showNumber(h.feels, '°'), showNumber(h.humidity, '%'), `${h.windDir} ${h.wind}${h.wind ? ' m/s' : ''}`, showNumber(h.pop, '%')].map((t) => el('td', '', t))))
	const table = el('div', 'table-responsive hourly-table', [el('table', 'table table-sm mb-0', [el('thead', '', [head]), el('tbody', '', rows)])])
	setDetail('dHourly', chartLegend(), box, el('details', 'mt-2', [el('summary', '', '用表格看逐時資料'), table]))
	drawHourlyChart(box, hours)
}

function redrawChart() {
	const box = document.querySelector('.chart-box')
	if (box && box.clientWidth && detailHours.length) drawHourlyChart(box, detailHours)
}

function renderWeek(days) {
	const slides = days.map((d) => {
		const card = el('div', 'day-card', [
			el('strong', '', formatTime(d.date, { weekday: 'long' })),
			el('span', 'day-date', formatTime(d.date, { month: 'numeric', day: 'numeric' })),
			createWeatherIcon(d.weather, d.night, 64),
			el('span', 'day-weather', d.weather),
			el('strong', 'day-temp', showRange(d.min, d.max)),
			el('span', '', `降雨 ${showNumber(d.pop, '%')}`),
			el('span', '', `紫外線 ${showNumber(d.uv)}`),
		])
		card.title = d.text
		return el('div', 'swiper-slide', [card])
	})
	const swiperEl = el('div', 'swiper', [el('div', 'swiper-wrapper', slides), el('div', 'swiper-pagination')])
	setDetail('dWeek', swiperEl, el('p', 'small text-secondary mt-2 mb-0', '氣象署只提供 3 天內的降雨機率，之後以「—」表示。'))
	// Swiper：手機左右滑動，電腦一次看完七天
	if (window.Swiper) new Swiper(swiperEl, { slidesPerView: 2.4, spaceBetween: 10, breakpoints: { 576: { slidesPerView: 4 }, 992: { slidesPerView: 7 } }, pagination: { el: swiperEl.querySelector('.swiper-pagination'), clickable: true } })
	else swiperEl.classList.add('swiper-fallback')
}

function renderStations(list) {
	const head = el('tr', '', ['測站', '地區', '海拔', '氣溫', '濕度', '風速', '今日雨量'].map((t) => el('th', '', t)))
	const rows = [...list].sort((a, b) => b.temp - a.temp).map((s) => el('tr', '', [s.name, s.town, showNumber(s.altitude, ' m'), showNumber(s.temp, '°'), showNumber(s.humidity, '%'), showNumber(s.wind, ' m/s'), showNumber(s.rain, ' mm')].map((t) => el('td', '', t))))
	setDetail('dStations', el('div', 'table-responsive', [el('table', 'table mb-0', [el('thead', '', [head]), el('tbody', '', rows)])]))
}
