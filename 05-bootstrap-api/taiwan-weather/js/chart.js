// 未來 48 小時圖表：上面是氣溫與體感折線，下面是降雨機率長條，共用同一條時間軸。

const CHART_COLORS = { temp: '#d95f1e', feels: '#6a4fc4', pop: '#2a78d6' }

function drawHourlyChart(box, hours) {
	const width = Math.max(320, Math.round(box.clientWidth))
	const pad = { left: 38, right: 14 }
	const tempBox = { top: 14, bottom: 178 }
	const popBox = { top: 216, bottom: 286 }
	const height = 314
	// 台灣時間 0、3、6…點開始的 3 小時時段編號（加 8 小時換算時區）
	const slotOf = (time) => Math.floor((time.getTime() + 8 * 3600e3) / (3 * 3600e3))
	const slotEnd = (key) => (key + 1) * 3 * 3600e3 - 8 * 3600e3
	const t0 = hours[0].time.getTime()
	const t1 = slotEnd(slotOf(hours.at(-1).time))
	const xOf = (ms) => pad.left + ((ms - t0) / (t1 - t0)) * (width - pad.left - pad.right)

	const values = hours.flatMap((h) => [h.temp, h.feels]).filter((v) => v !== null)
	const low = Math.floor((Math.min(...values) - 1) / 5) * 5
	const high = Math.ceil((Math.max(...values) + 1) / 5) * 5
	const yTemp = (v) => tempBox.bottom - ((v - low) / (high - low)) * (tempBox.bottom - tempBox.top)
	const yPop = (v) => popBox.bottom - (v / 100) * (popBox.bottom - popBox.top)

	const svg = svgEl('svg', { viewBox: `0 0 ${width} ${height}`, width, height, class: 'hourly-svg', tabindex: 0, role: 'img', 'aria-label': '未來 48 小時氣溫、體感溫度與降雨機率圖，左右方向鍵可逐時查看' })
	const text = (x, y, content, anchor = 'middle') => {
		const node = svgEl('text', { x, y, 'text-anchor': anchor, class: 'axis-text' })
		node.textContent = content
		return node
	}
	const gridLine = (y) => svgEl('path', { class: 'grid-line', d: `M${pad.left} ${y}H${width - pad.right}` })

	for (let v = low; v <= high; v += 5) svg.append(gridLine(yTemp(v)), text(pad.left - 8, yTemp(v) + 4, `${v}°`, 'end'))
	for (const v of [0, 50, 100]) svg.append(gridLine(yPop(v)), text(pad.left - 8, yPop(v) + 4, `${v}%`, 'end'))
	svg.append(text(pad.left, popBox.top - 12, '降雨機率', 'start'))

	const step = width < 560 ? 12 : 6
	for (const h of hours) {
		const hour = taipeiHour(h.time)
		if (hour % step !== 0) continue
		const x = xOf(h.time.getTime())
		if (x > width - 26) continue
		svg.append(text(Math.max(x, pad.left + 8), height - 8, hour === 0 ? formatTime(h.time, { month: 'numeric', day: 'numeric' }) : `${hour}時`))
	}

	// 降雨機率每 3 小時才一筆，同一時段只畫一根長條
	const slots = []
	for (const h of hours) {
		const key = slotOf(h.time)
		if (slots.at(-1)?.key !== key) slots.push({ key, pop: h.pop, start: h.time.getTime(), end: slotEnd(key) })
	}
	for (const s of slots.filter((s) => s.pop)) {
		const slotWidth = xOf(s.end) - xOf(s.start)
		const w = Math.max(2, Math.min(24, slotWidth - 2))
		const x = xOf(s.start) + (slotWidth - w) / 2
		const y = yPop(s.pop)
		const r = Math.min(4, w / 2, popBox.bottom - y)
		svg.append(svgEl('path', { fill: CHART_COLORS.pop, d: `M${x} ${popBox.bottom}V${y + r}Q${x} ${y} ${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${popBox.bottom}Z` }))
	}

	for (const key of ['feels', 'temp']) {
		const points = hours.filter((h) => h[key] !== null).map((h) => `${xOf(h.time.getTime()).toFixed(1)} ${yTemp(h[key]).toFixed(1)}`)
		if (points.length) svg.append(svgEl('path', { class: 'data-line', stroke: CHART_COLORS[key], d: `M${points.join('L')}` }))
	}

	const cross = svgEl('path', { class: 'crosshair' })
	const dots = { temp: svgEl('circle', { class: 'chart-dot', r: 5, fill: CHART_COLORS.temp }), feels: svgEl('circle', { class: 'chart-dot', r: 5, fill: CHART_COLORS.feels }) }
	const hover = svgEl('g', { visibility: 'hidden' }, [cross, dots.feels, dots.temp])
	svg.append(hover)
	const tip = el('div', 'chart-tip')
	tip.hidden = true

	let current = 0
	const show = (index) => {
		current = Math.max(0, Math.min(hours.length - 1, index))
		const h = hours[current]
		const x = xOf(h.time.getTime())
		hover.setAttribute('visibility', 'visible')
		cross.setAttribute('d', `M${x} ${tempBox.top}V${popBox.bottom}`)
		for (const key of ['temp', 'feels']) {
			dots[key].setAttribute('visibility', h[key] === null ? 'hidden' : 'inherit')
			dots[key].setAttribute('cx', x)
			dots[key].setAttribute('cy', h[key] === null ? 0 : yTemp(h[key]))
		}
		const row = (key, value, label) => {
			const line = el('span', 'tip-key')
			line.style.background = CHART_COLORS[key]
			return el('div', 'tip-row', [line, el('strong', '', value), el('span', '', label)])
		}
		tip.hidden = false
		tip.replaceChildren(
			el('div', 'tip-time', `${formatTime(h.time, { month: 'numeric', day: 'numeric', weekday: 'short', hour: '2-digit' })} ${h.weather}`),
			row('temp', showNumber(h.temp, '°'), '氣溫'),
			row('feels', showNumber(h.feels, '°'), '體感'),
			row('pop', showNumber(h.pop, '%'), '降雨'),
		)
		tip.style.left = `${x > width / 2 ? x - tip.offsetWidth - 12 : x + 12}px`
	}
	const hide = () => {
		hover.setAttribute('visibility', 'hidden')
		tip.hidden = true
	}
	const byPointer = (e) => {
		const ms = t0 + ((e.clientX - svg.getBoundingClientRect().left - pad.left) / (width - pad.left - pad.right)) * (t1 - t0)
		show(hours.reduce((best, h, i) => (Math.abs(h.time - ms) < Math.abs(hours[best].time - ms) ? i : best), 0))
	}
	svg.addEventListener('pointermove', byPointer)
	svg.addEventListener('pointerdown', byPointer)
	svg.addEventListener('pointerleave', hide)
	svg.addEventListener('focus', () => show(current))
	svg.addEventListener('blur', hide)
	svg.addEventListener('keydown', (e) => {
		if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
		e.preventDefault()
		show(current + (e.key === 'ArrowRight' ? 1 : -1))
	})

	box.replaceChildren(svg, tip)
}

function chartLegend() {
	return el('div', 'chart-legend', [['temp', '氣溫'], ['feels', '體感溫度']].map(([key, label]) => {
		const line = el('span', 'tip-key')
		line.style.background = CHART_COLORS[key]
		return el('span', '', [line, label])
	}))
}
