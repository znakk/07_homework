// 天氣小動畫：依天氣描述選圖示，動畫寫在 css/weather-icons.css

const SVG_NS = 'http://www.w3.org/2000/svg'
const CLOUD_PATH = 'M18 46h28a10 10 0 0 0 1-19.9A14 14 0 0 0 20.3 29 8.6 8.6 0 0 0 18 46z'
const SUN_RAYS = [0, 45, 90, 135, 180, 225, 270, 315].map((a) => `<path d="M32 9v7" transform="rotate(${a} 32 32)"/>`).join('')
const SUN = `<circle class="wi-sun" cx="32" cy="32" r="11.5"/><g class="wi-rays">${SUN_RAYS}</g>`
const MOON = '<path class="wi-moon" d="M38 14a19 19 0 1 0 13 29A17 17 0 0 1 38 14z"/><circle class="wi-star" cx="49" cy="19" r="1.8"/><circle class="wi-star wi-d2" cx="54" cy="29" r="1.3"/>'
const cloudOf = (cls, transform = '') => `<g transform="${transform}"><path class="wi-cloud ${cls}" d="${CLOUD_PATH}"/></g>`
const dropsOf = (xs) => xs.map((x, i) => `<path class="wi-drop wi-d${i + 1}" d="M${x} 45l-3 8"/>`).join('')

// 全部是寫死的固定圖形，沒有外部資料，所以可以安全使用 innerHTML
const ICONS = {
	clear: SUN,
	clearNight: MOON,
	partly: `<g transform="translate(14 -7) scale(.82)">${SUN}</g>${cloudOf('wi-light', 'translate(-3 6)')}`,
	partlyNight: `<g transform="translate(14 -5) scale(.8)">${MOON}</g>${cloudOf('wi-light', 'translate(-3 6)')}`,
	cloudy: `${cloudOf('wi-dark wi-slow', 'translate(18 0) scale(.75)')}${cloudOf('wi-light', 'translate(-3 5)')}`,
	overcast: `${cloudOf('wi-darker wi-slow', 'translate(16 -2) scale(.8)')}${cloudOf('wi-dark', 'translate(-3 5)')}`,
	rain: `${cloudOf('wi-dark', 'translate(0 -6)')}${dropsOf([24, 34, 44])}`,
	thunder: `${cloudOf('wi-darker', 'translate(0 -8)')}<path class="wi-bolt" d="M34 34l-9 13h7l-3 11 11-15h-7l4-9z"/>${dropsOf([20, 50])}`,
	fog: `${cloudOf('wi-dark', 'translate(0 -9)')}<path class="wi-fog" d="M14 44h34"/><path class="wi-fog wi-d2" d="M19 50h32"/><path class="wi-fog wi-d3" d="M14 56h28"/>`,
	snow: `${cloudOf('wi-dark', 'translate(0 -6)')}<circle class="wi-flake" cx="24" cy="48" r="2.4"/><circle class="wi-flake wi-d2" cx="34" cy="48" r="2.4"/><circle class="wi-flake wi-d3" cx="44" cy="48" r="2.4"/>`,
}

function weatherKind(text, night = false) {
	const t = text || ''
	if (t.includes('雷')) return 'thunder'
	if (t.includes('雪')) return 'snow'
	if (t.includes('雨')) return 'rain'
	if (t.includes('晴')) {
		const base = /雲|陰/.test(t) ? 'partly' : 'clear'
		return night ? `${base}Night` : base
	}
	if (t.includes('霧') || t.includes('靄')) return 'fog'
	if (t.includes('陰')) return 'overcast'
	return 'cloudy'
}

function createWeatherIcon(text, night, size = 48) {
	const svg = document.createElementNS(SVG_NS, 'svg')
	svg.setAttribute('viewBox', '0 0 64 64')
	svg.setAttribute('width', size)
	svg.setAttribute('height', size)
	svg.setAttribute('class', 'wi')
	svg.setAttribute('aria-hidden', 'true')
	svg.innerHTML = ICONS[weatherKind(text, night)]
	return svg
}
