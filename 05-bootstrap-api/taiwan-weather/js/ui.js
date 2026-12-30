// 畫面層：狀態提示、我的專屬預報、主播字幕。外部資料一律用 textContent 放進畫面。

const statusEl = document.querySelector('#status')
const mineListEl = document.querySelector('#mineList')
const addSelectEl = document.querySelector('#addSelect')
const lowerThirdEl = document.querySelector('#lowerThird')
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

// 建立元素的小工具：el('p', 'text-muted', '文字')；文字用 textContent，不會被當成 HTML 執行
function el(tag, className = '', content = null) {
	const node = document.createElement(tag)
	if (className) node.className = className
	if (Array.isArray(content)) node.append(...content.filter((c) => c !== null && c !== undefined))
	else if (content !== null) node.textContent = content
	return node
}

function iconEl(name) {
	const i = el('i', `bi bi-${name}`)
	i.setAttribute('aria-hidden', 'true')
	return i
}

function actionButton(className, text, action, county) {
	const btn = el('button', className, text)
	btn.type = 'button'
	btn.dataset.action = action
	if (county) btn.dataset.county = county
	return btn
}

// ---------- 文字格式 ----------

const showNumber = (value, unit = '') => (value === null || value === undefined ? '—' : `${Math.round(value * 10) / 10}${unit}`)
const showRange = (min, max) => (min === max ? showNumber(min, '°') : `${showNumber(min)}–${showNumber(max, '°')}`)

function formatTime(date, options) {
	return new Intl.DateTimeFormat('zh-TW', { timeZone: 'Asia/Taipei', hourCycle: 'h23', ...options }).format(date)
}

function periodLabel(period) {
	const today = taipeiDay(new Date())
	const day = taipeiDay(period.start)
	const isToday = day <= today
	if (!period.night) return isToday ? '今天白天' : '明天白天'
	if (taipeiHour(period.start) < 6) return isToday ? '今日凌晨' : '明日凌晨'
	return isToday || taipeiDay(period.end) === today ? '今晚明晨' : '明晚'
}

// ---------- 三種狀態 ----------

function loadingBlock(text) {
	const spinner = el('div', 'spinner-border spinner-border-sm')
	spinner.setAttribute('aria-hidden', 'true')
	return el('div', 'loading-block', [spinner, el('span', '', text)])
}

function errorBlock(message, actions = []) {
	const box = el('div', 'alert alert-danger d-flex flex-wrap align-items-center gap-2 mb-3', [iconEl('exclamation-triangle-fill'), el('span', 'me-auto', message), ...actions])
	box.setAttribute('role', 'alert')
	return box
}

function emptyBlock(message) {
	return el('div', 'alert alert-secondary mb-3', message)
}

const showLoading = () => statusEl.replaceChildren(el('div', 'alert alert-info mb-3', [loadingBlock('正在向氣象署取得最新預報…')]))
const clearStatus = () => statusEl.replaceChildren()

function showLoadError(message) {
	statusEl.replaceChildren(errorBlock(message, [actionButton('btn btn-sm btn-danger', '重新載入', 'retry'), actionButton('btn btn-sm btn-outline-danger', '先看示範資料', 'demo')]))
}

function showDemoNotice(noKey) {
	const text = noKey ? '目前是示範資料，不是真實天氣。把氣象署金鑰填進 .env 後，重新載入就會換成即時資料。' : '目前是示範資料，不是真實天氣。'
	statusEl.replaceChildren(el('div', 'alert alert-warning d-flex flex-wrap align-items-center gap-2 mb-3', [iconEl('info-circle-fill'), el('span', 'me-auto', text), actionButton('btn btn-sm btn-dark', '重新載入', 'retry')]))
}

function showSearchEmpty(keyword) {
	hideSearchEmpty()
	const box = emptyBlock(`查無資料：沒有符合「${keyword}」的縣市，試試「台中」或「花蓮」。`)
	box.id = 'searchEmpty'
	statusEl.append(box)
}

function hideSearchEmpty() {
	document.querySelector('#searchEmpty')?.remove()
}

// 把錯誤轉成看得懂、知道怎麼處理的說明
function describeError(err) {
	const code = err.response?.data?.code
	if (code === 'BAD_KEY') return '氣象署不接受這組金鑰，請檢查 .env 的 CWA_API_KEY 是否完整貼上。'
	if (code) return `${err.response.data.message}。`
	if (err.response?.status === 404 || err.response?.status === 405) return '找不到後端 /api/weather。請用 node dev-server.mjs 啟動（Live Server 不會執行後端程式）。'
	return '連線失敗，請確認網路與本機伺服器是否正常。'
}

function showToast(message) {
	document.querySelector('#toastText').textContent = message
	bootstrap.Toast.getOrCreateInstance(document.querySelector('#toast'), { delay: 2600 }).show()
}

// ---------- 我的專屬預報 ----------

function renderAddOptions(settings) {
	const rest = COUNTY_ORDER.filter((name) => !settings.counties.includes(name))
	const first = el('option', '', rest.length ? '選擇縣市…' : '22 縣市都加入了')
	first.value = ''
	addSelectEl.replaceChildren(first, ...rest.map((name) => el('option', '', name)))
}

function reminderList(county, settings) {
	const rain = county.periods.find((p) => p.pop !== null && p.pop >= settings.rainAlert)
	const cold = county.periods.find((p) => p.min !== null && p.min <= settings.coldAlert)
	const items = []
	if (rain) items.push(el('div', 'reminder reminder-rain', [iconEl('umbrella-fill'), el('span', '', `${periodLabel(rain)}降雨機率 ${rain.pop}%，記得帶傘`)]))
	if (cold) items.push(el('div', 'reminder reminder-cold', [iconEl('thermometer-low'), el('span', '', `${periodLabel(cold)}低溫 ${cold.min}°，多穿一件`)]))
	return items
}

function mineCard(county, settings) {
	const now = county.periods[0]
	const remove = actionButton('btn-close', null, 'remove', county.name)
	remove.setAttribute('aria-label', `移除${county.name}`)

	const later = county.periods.slice(1).map((p) =>
		el('div', 'mine-later', [
			el('span', 'mine-later-label', periodLabel(p)),
			createWeatherIcon(p.weather, p.night, 30),
			el('strong', '', showRange(p.min, p.max)),
			el('span', '', `雨 ${showNumber(p.pop, '%')}`),
		]),
	)

	const card = el('article', 'mine-card', [
		el('div', 'mine-head', [el('h3', '', county.name), el('span', 'mine-period', periodLabel(now)), remove]),
		el('div', 'mine-now', [
			createWeatherIcon(now.weather, now.night, 84),
			el('div', '', [el('div', 'mine-temp', showRange(now.min, now.max)), el('div', '', `${now.weather}，降雨機率 ${showNumber(now.pop, '%')}`)]),
		]),
		...reminderList(county, settings),
		el('div', 'mine-laters', later),
		actionButton('btn btn-outline-dark btn-sm w-100', '看詳細分析', 'detail', county.name),
	])
	card.dataset.card = county.name
	return card
}

function renderMine(overview, settings) {
	renderAddOptions(settings)
	if (settings.counties.length === 0) {
		mineListEl.replaceChildren(el('div', 'mine-empty', '還沒有加入縣市。從上面的選單挑兩個你最常待的地方，預報就會固定顯示在這裡。'))
		return
	}
	const cards = settings.counties.map((name) => {
		const county = overview.find((c) => c.name === name)
		if (county) return mineCard(county, settings)
		return el('div', 'mine-card', [el('div', 'mine-head', [el('h3', '', name), actionButton('btn btn-sm btn-link', '移除', 'remove', name)]), el('p', 'mb-0', '查無這個縣市的預報資料。')])
	})
	mineListEl.replaceChildren(...cards)
}

function renderAlertInputs(settings) {
	for (const [id, key] of [['rain', 'rainAlert'], ['cold', 'coldAlert']]) {
		document.querySelector(`#${key}`).value = settings[key]
		document.querySelector(`#${id}Out`).textContent = settings[key]
	}
}

// ---------- 主播字幕 ----------

function anchorLine(county, period) {
	const parts = [`${periodLabel(period)}${period.weather}`]
	if (period.pop !== null) {
		if (period.pop >= 60) parts.push('出門請帶傘')
		else if (period.pop >= 30) parts.push('建議備著雨具')
		else parts.push('降雨機會不高')
	}
	if (period.max - period.min >= 8) parts.push(`溫差有 ${period.max - period.min} 度，早晚加件外套`)
	else if (period.comfort) parts.push(`體感${period.comfort}`)
	return `${parts.join('，')}。`
}

function renderLowerThird(county, periodIndex) {
	const period = county.periods[periodIndex] ?? county.periods[0]
	lowerThirdEl.hidden = false
	document.querySelector('#ltName').textContent = county.name
	document.querySelector('#ltMain').replaceChildren(createWeatherIcon(period.weather, period.night, 44), el('strong', '', showRange(period.min, period.max)), el('span', '', `降雨 ${showNumber(period.pop, '%')}`))
	document.querySelector('#ltText').textContent = anchorLine(county, period)
	// GSAP：字幕切換時由左滑入
	if (window.gsap && !reduceMotion) {
		gsap.fromTo('#ltName', { xPercent: -30, opacity: 0 }, { xPercent: 0, opacity: 1, duration: 0.35, ease: 'power2.out', overwrite: true })
		gsap.fromTo('.lt-body', { x: -24, opacity: 0 }, { x: 0, opacity: 1, duration: 0.45, delay: 0.08, ease: 'power2.out', overwrite: true })
	}
}

function renderTourButton(playing) {
	const btn = document.querySelector('#tourToggle')
	btn.setAttribute('aria-label', playing ? '暫停播報' : '開始播報')
	btn.replaceChildren(iconEl(playing ? 'pause-fill' : 'play-fill'))
}
