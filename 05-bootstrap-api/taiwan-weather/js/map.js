// 台灣地圖：縣市上色、天氣標籤、引線。

const mapEl = document.querySelector('#map')
const legendEl = document.querySelector('#legend')
const compactMap = window.matchMedia('(max-width: 767.98px)')
const CHIP = { width: 138, height: 60 }

// 兩種版面：電腦版標籤沿著海岸線排；手機版排成左右兩欄，字才夠大
const MAP_LAYOUTS = {
	wide: {
		width: 950,
		height: 945,
		main: { x: 290, y: 42, scale: 0.86 },
		insets: { 連江縣: [34, 24, 0.9], 金門縣: [34, 214, 0.9], 澎湖縣: [24, 420, 1] },
		chips: {
			連江縣: [12, 124], 金門縣: [12, 302], 澎湖縣: [6, 530],
			桃園市: [376, 30], 新竹市: [328, 98], 新竹縣: [290, 166], 苗栗縣: [250, 234], 臺中市: [212, 302], 彰化縣: [180, 370], 雲林縣: [160, 438],
			嘉義市: [156, 506], 嘉義縣: [150, 574], 臺南市: [148, 642], 高雄市: [176, 716], 屏東縣: [540, 800],
			基隆市: [790, 22], 臺北市: [790, 92], 新北市: [790, 162], 宜蘭縣: [770, 246], 南投縣: [750, 330], 花蓮縣: [728, 414], 臺東縣: [668, 610],
		},
	},
	compact: {
		width: 620,
		height: 850,
		main: { x: 158, y: 110, scale: 0.6 },
		insets: { 連江縣: [164, 14, 0.62], 澎湖縣: [396, 690, 0.66], 金門縣: [396, 772, 0.66] },
		chips: Object.fromEntries([
			...['連江縣', '桃園市', '新竹市', '新竹縣', '苗栗縣', '臺中市', '彰化縣', '雲林縣', '嘉義市', '嘉義縣', '臺南市'].map((n, i) => [n, [4, 8 + i * 77]]),
			...['基隆市', '臺北市', '新北市', '宜蘭縣', '南投縣', '花蓮縣', '臺東縣', '高雄市', '屏東縣', '澎湖縣', '金門縣'].map((n, i) => [n, [478, 8 + i * 77]]),
		]),
	},
}

const LAYERS = {
	temp: {
		title: '平均氣溫',
		unit: '°',
		stops: [[12, '#4a86c5'], [16, '#8ab6dd'], [20, '#c3d9e8'], [24, '#ece6d3'], [28, '#f3c583'], [32, '#e98f45'], [Infinity, '#cf4f2c']],
		value: (p) => (p.min === null || p.max === null ? null : (p.min + p.max) / 2),
	},
	pop: {
		title: '降雨機率',
		unit: '%',
		stops: [[20, '#eef4f8'], [40, '#c5dcef'], [60, '#90bce3'], [80, '#5594cf'], [Infinity, '#2467a8']],
		value: (p) => p.pop,
	},
}

let mapShapes = null
let mapParts = {} // 縣市名稱 ➔ { land, chip, icon, temp, sub }

function svgEl(tag, attrs = {}, children = []) {
	const node = document.createElementNS(SVG_NS, tag)
	for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value)
	node.append(...children)
	return node
}

function layerColor(layer, period) {
	const value = LAYERS[layer].value(period)
	return value === null ? '#d5dbdf' : LAYERS[layer].stops.find(([limit]) => value < limit)[1]
}

// 依螢幕寬度畫出地圖骨架（還沒有天氣資料）
function drawMap(shapes) {
	mapShapes = shapes
	mapParts = {}
	const layout = compactMap.matches ? MAP_LAYOUTS.compact : MAP_LAYOUTS.wide
	const lands = svgEl('g', { class: 'lands' })
	const lines = svgEl('g', { class: 'leaders' })
	const chips = svgEl('g', { class: 'chips' })

	for (const shape of shapes.counties) {
		const inset = layout.insets[shape.name]
		const [ox, oy, scale] = inset ?? [layout.main.x, layout.main.y, layout.main.scale]
		const land = svgEl('path', { d: shape.path, class: 'land', transform: `translate(${ox} ${oy}) scale(${scale})`, 'data-county': shape.name })
		if (inset) lands.append(svgEl('rect', { class: 'inset', x: ox - 8, y: oy - 8, width: 100 * scale + 16, height: 100 * scale + 16, rx: 8 }))
		lands.append(land)

		const [x, y] = layout.chips[shape.name]
		if (!inset) {
			const cx = ox + shape.center[0] * scale
			const cy = oy + shape.center[1] * scale
			const fromX = x + CHIP.width / 2 < cx ? x + CHIP.width : x
			lines.append(svgEl('path', { class: 'leader', d: `M${fromX} ${y + CHIP.height / 2}L${cx} ${cy}` }), svgEl('circle', { class: 'anchor-dot', cx, cy, r: 4.5 }))
		}

		const name = svgEl('text', { class: 'chip-name', x: 58, y: 25 })
		name.textContent = shape.name
		const temp = svgEl('text', { class: 'chip-temp', x: 58, y: 50 })
		const icon = svgEl('g', { transform: 'translate(3 4)' })
		const body = svgEl('g', { class: 'chip-body' }, [svgEl('rect', { class: 'chip-bg', width: CHIP.width, height: CHIP.height, rx: 10 }), icon, name, temp])
		const chip = svgEl('g', { class: 'chip', transform: `translate(${x} ${y})`, role: 'button', tabindex: 0, 'data-county': shape.name }, [body])
		chips.append(chip)
		mapParts[shape.name] = { land, chip, icon, temp }
	}

	mapEl.setAttribute('viewBox', `0 0 ${layout.width} ${layout.height}`)
	mapEl.replaceChildren(lands, lines, chips)
}

// 把某個時段的天氣填進地圖
function updateMap(overview, periodIndex, layer) {
	for (const [name, part] of Object.entries(mapParts)) {
		const county = overview.find((c) => c.name === name)
		const period = county?.periods[periodIndex]
		if (!period) {
			part.temp.textContent = '無資料'
			part.icon.replaceChildren()
			part.land.style.fill = '#d5dbdf'
			part.chip.setAttribute('aria-label', `${name}，查無資料`)
			continue
		}
		part.icon.replaceChildren(createWeatherIcon(period.weather, period.night, 52))
		part.temp.textContent = layer === 'pop' ? showNumber(period.pop, '%') : showRange(period.min, period.max)
		part.land.style.fill = layerColor(layer, period)
		part.chip.setAttribute('aria-label', `${name}，${period.weather}，${showRange(period.min, period.max)}，降雨機率 ${showNumber(period.pop, '%')}，看詳細分析`)
	}
	renderLegend(layer)
}

function renderLegend(layer) {
	const { title, unit, stops } = LAYERS[layer]
	const swatches = stops.map(([limit, color], i) => {
		const label = limit === Infinity ? `${stops[i - 1][0]}${unit}以上` : i === 0 ? `低於 ${limit}${unit}` : `${stops[i - 1][0]}–${limit}${unit}`
		const swatch = el('span', 'legend-swatch')
		swatch.style.background = color
		return el('div', 'legend-row', [swatch, el('span', '', label)])
	})
	legendEl.replaceChildren(el('div', 'legend-title', title), ...swatches)
}

// 主播正在播報的縣市
function highlightCounty(name) {
	for (const [key, part] of Object.entries(mapParts)) {
		part.chip.classList.toggle('is-active', key === name)
		part.land.classList.toggle('is-active', key === name)
	}
	// SVG 沒有 z-index，移到最後面才不會被鄰居的邊線蓋住
	const land = mapParts[name]?.land
	if (land) land.parentNode.append(land)
}

// 淡化不在名單內的縣市；傳 null 代表全部正常顯示
function filterMap(names) {
	mapEl.classList.toggle('is-filtered', names !== null)
	for (const [key, part] of Object.entries(mapParts)) {
		const off = names !== null && !names.includes(key)
		part.chip.classList.toggle('is-dim', off)
		part.land.classList.toggle('is-dim', off)
	}
}

// GSAP：開場時標籤由北到南依序彈出
function playMapIntro() {
	if (!window.gsap || reduceMotion) return
	const bodies = COUNTY_ORDER.map((name) => mapParts[name]?.chip.firstChild).filter(Boolean)
	gsap.from(bodies, { opacity: 0, y: 18, duration: 0.45, stagger: 0.035, ease: 'back.out(1.6)', clearProps: 'all' })
	gsap.from('.leaders', { opacity: 0, duration: 0.6, delay: 0.7, clearProps: 'all' })
}
