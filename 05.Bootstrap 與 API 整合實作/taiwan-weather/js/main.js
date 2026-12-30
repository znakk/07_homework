// 入口：開頁流程、狀態、所有按鈕事件。

const TOUR_SECONDS = 6
const state = {
	overview: [],
	settings: { counties: [], rainAlert: 50, coldAlert: 14 },
	period: 0,
	layer: 'temp',
	onlyMine: false,
	current: null, // 主播正在播報的縣市
	playing: !reduceMotion,
}
let tourTimer = null

// ---------- 開頁流程 ----------

async function init() {
	try {
		const [shapes, settings] = await Promise.all([getMapShapes(), loadSettings()])
		state.settings = settings
		drawMap(shapes)
		renderAlertInputs(settings)
		renderAddOptions(settings)
	} catch (err) {
		console.error(err)
		statusEl.replaceChildren(errorBlock('網站檔案讀取失敗，請用 node dev-server.mjs 啟動後再開啟。'))
		return
	}
	await refresh(new URLSearchParams(location.search).get('demo') === '1')
}

async function refresh(forceDemo = false) {
	showLoading()
	let demoReason = null
	try {
		disableDemo()
		if (forceDemo) {
			await enableDemo()
			demoReason = 'manual'
		}
		let list
		try {
			list = await getOverview()
		} catch (err) {
			// 還沒填金鑰：自動改用示範資料，並在畫面上清楚標示
			if (err.response?.data?.code !== 'NO_KEY') throw err
			await enableDemo()
			demoReason = 'no-key'
			list = await getOverview()
		}
		state.overview = list
		state.period = 0
		if (list.length === 0) {
			statusEl.replaceChildren(emptyBlock('查無資料：氣象署目前沒有回傳預報，請稍後再試。'))
			renderAll()
			return
		}
		if (demoReason) showDemoNotice(demoReason === 'no-key')
		else clearStatus()
		renderAll()
		playMapIntro()
		restartTour()
	} catch (err) {
		console.error(err.message)
		showLoadError(describeError(err))
	}
}

function renderAll() {
	renderPeriodButtons()
	updateMap(state.overview, state.period, state.layer)
	applyFilter()
	renderMine(state.overview, state.settings)
	const names = tourNames()
	if (names.length) speak(names.includes(state.current) ? state.current : names[0])
	else lowerThirdEl.hidden = true
}

function renderPeriodButtons() {
	const buttons = (state.overview[0]?.periods ?? []).map((p, i) => {
		const btn = el('button', `btn btn-stage${i === state.period ? ' active' : ''}`, periodLabel(p))
		btn.type = 'button'
		btn.dataset.period = i
		btn.setAttribute('aria-pressed', i === state.period)
		return btn
	})
	document.querySelector('#periodButtons').replaceChildren(...buttons)
}

const findCounty = (name) => state.overview.find((c) => c.name === name)

// ---------- 主播輪播 ----------

function tourNames() {
	const all = state.overview.map((c) => c.name)
	return state.onlyMine && state.settings.counties.length ? all.filter((n) => state.settings.counties.includes(n)) : all
}

function speak(name) {
	const county = findCounty(name)
	if (!county) return
	state.current = name
	highlightCounty(name)
	renderLowerThird(county, state.period)
}

function stepTour(offset) {
	const names = tourNames()
	if (!names.length) return
	const index = names.indexOf(state.current)
	speak(names[(index + offset + names.length) % names.length])
}

function restartTour() {
	clearInterval(tourTimer)
	renderTourButton(state.playing)
	if (state.playing) tourTimer = setInterval(() => {
		// 看分析或切到別的分頁時不要繼續播
		if (!document.hidden && !detailModalEl.classList.contains('show')) stepTour(1)
	}, TOUR_SECONDS * 1000)
}

// ---------- 我的縣市 ----------

function applyFilter() {
	filterMap(state.onlyMine && state.settings.counties.length ? state.settings.counties : null)
}

function updateSettings(change) {
	Object.assign(state.settings, change)
	saveSettings(state.settings)
	renderMine(state.overview, state.settings)
	applyFilter()
	renderPinButton()
}

function addCounty(name) {
	if (!name || state.settings.counties.includes(name)) return
	updateSettings({ counties: [...state.settings.counties, name] })
	const card = mineListEl.querySelector(`[data-card="${name}"]`)
	if (card && window.gsap && !reduceMotion) gsap.from(card, { opacity: 0, y: 24, duration: 0.4, clearProps: 'all' })
	showToast(`已加入${name}`)
}

function removeCounty(name) {
	updateSettings({ counties: state.settings.counties.filter((c) => c !== name) })
	showToast(`已移除${name}`)
}

function renderPinButton() {
	const pinned = state.settings.counties.includes(detailCounty)
	document.querySelector('#detailPin').textContent = pinned ? '從專屬預報移除' : '加入專屬預報'
}

function showDetail(name) {
	const county = findCounty(name)
	if (!county) return
	speak(name)
	openDetail(county)
	renderPinButton()
}

// ---------- 事件 ----------

function onMapSelect(e) {
	const target = e.target.closest('[data-county]')
	if (target) showDetail(target.dataset.county)
}
mapEl.addEventListener('click', onMapSelect)
mapEl.addEventListener('keydown', (e) => {
	if (e.key !== 'Enter' && e.key !== ' ') return
	e.preventDefault()
	onMapSelect(e)
})

document.querySelector('.stage-bar').addEventListener('click', (e) => {
	const btn = e.target.closest('button')
	if (!btn) return
	if (btn.dataset.period) {
		state.period = Number(btn.dataset.period)
		renderPeriodButtons()
		document.querySelector(`[data-period="${state.period}"]`).focus()
	} else if (btn.dataset.layer) {
		state.layer = btn.dataset.layer
		document.querySelectorAll('[data-layer]').forEach((b) => {
			b.classList.toggle('active', b === btn)
			b.setAttribute('aria-pressed', b === btn)
		})
	}
	updateMap(state.overview, state.period, state.layer)
	if (state.current) speak(state.current)
})

document.querySelector('#onlyMine').addEventListener('change', (e) => {
	if (e.target.checked && state.settings.counties.length === 0) {
		e.target.checked = false
		showToast('請先在「我的專屬預報」加入縣市')
		return
	}
	state.onlyMine = e.target.checked
	applyFilter()
	const names = tourNames()
	if (names.length && !names.includes(state.current)) speak(names[0])
	restartTour()
})

lowerThirdEl.addEventListener('click', (e) => {
	const action = e.target.closest('[data-tour]')?.dataset.tour
	if (!action) return
	if (action === 'open') return showDetail(state.current)
	if (action === 'toggle') state.playing = !state.playing
	if (action === 'prev') stepTour(-1)
	if (action === 'next') stepTour(1)
	restartTour()
})

// 動態產生的按鈕：監聽外層，再看 data-action（事件委派）
function onAction(e) {
	const btn = e.target.closest('[data-action]')
	if (!btn) return
	const { action, county } = btn.dataset
	if (action === 'retry') refresh()
	if (action === 'demo') refresh(true)
	if (action === 'remove') removeCounty(county)
	if (action === 'detail') showDetail(county)
	if (action === 'retry-detail') openDetail(findCounty(detailCounty))
}
statusEl.addEventListener('click', onAction)
mineListEl.addEventListener('click', onAction)
detailBodyEl.addEventListener('click', onAction)

document.querySelector('#addForm').addEventListener('submit', (e) => {
	e.preventDefault()
	addCounty(addSelectEl.value)
})

document.querySelector('#detailPin').addEventListener('click', () => {
	if (state.settings.counties.includes(detailCounty)) removeCounty(detailCounty)
	else addCounty(detailCounty)
})

document.querySelector('#alertSettings').addEventListener('input', (e) => {
	updateSettings({ [e.target.id]: Number(e.target.value) })
	renderAlertInputs(state.settings)
})

const searchInputEl = document.querySelector('#searchInput')
document.querySelector('#countyList').append(...COUNTY_ORDER.map((name) => {
	const option = el('option')
	option.value = name
	return option
}))
// 打字時即時篩選地圖
searchInputEl.addEventListener('input', () => {
	const keyword = normalizeCounty(searchInputEl.value)
	hideSearchEmpty()
	if (!keyword) return applyFilter()
	const matches = COUNTY_ORDER.filter((name) => name.includes(keyword))
	filterMap(matches)
	if (matches.length === 0) showSearchEmpty(searchInputEl.value.trim())
})
document.querySelector('#searchForm').addEventListener('submit', (e) => {
	e.preventDefault()
	const keyword = normalizeCounty(searchInputEl.value)
	const match = keyword && COUNTY_ORDER.find((name) => name.includes(keyword))
	if (!match) return
	searchInputEl.value = ''
	applyFilter()
	showDetail(match)
})

// 圖表要等 Modal 完全打開才量得到正確寬度
detailModalEl.addEventListener('shown.bs.modal', redrawChart)
window.addEventListener('resize', redrawChart)
compactMap.addEventListener('change', () => {
	if (!mapShapes) return
	drawMap(mapShapes)
	updateMap(state.overview, state.period, state.layer)
	applyFilter()
	if (state.current) highlightCounty(state.current)
})

function tickClock() {
	document.querySelector('#clock').textContent = formatTime(new Date(), { month: 'long', day: 'numeric', weekday: 'long', hour: '2-digit', minute: '2-digit' })
}
tickClock()
setInterval(tickClock, 10000)

init()
