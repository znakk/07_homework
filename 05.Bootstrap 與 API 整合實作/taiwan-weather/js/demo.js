// 示範資料：還沒填金鑰時使用。用 data/demo.json 的虛構數值，
// 組成「和氣象署一模一樣的格式」，讓後面的整理與畫面程式完全不用改。

function demoIso(ms) {
	return new Date(ms + 8 * 3600e3).toISOString().slice(0, 19) + '+08:00'
}

function buildDemoResponse(seeds, dataset, county) {
	const HOUR = 3600e3
	const now = Date.now()
	const hourStart = Math.floor(now / HOUR) * HOUR
	// 目前所在的 12 小時時段（台灣時間 06 或 18 點開始）
	const half = Math.floor((now + 2 * HOUR) / (12 * HOUR)) * 12 * HOUR - 2 * HOUR
	const seed = seeds.find((s) => s.name === county)
	const isNight = (ms) => isNightTime(new Date(ms))

	if (dataset === 'overview') {
		const element = (elementName, valueAt) => ({
			elementName,
			time: [0, 1, 2].map((i) => {
				const start = half + i * 12 * HOUR
				return { startTime: demoIso(start).slice(0, 19).replace('T', ' '), endTime: demoIso(start + 12 * HOUR).slice(0, 19).replace('T', ' '), parameter: { parameterName: String(valueAt(i, isNight(start))) } }
			}),
		})
		return {
			records: {
				location: seeds.map((s) => ({
					locationName: s.name,
					weatherElement: [
						element('Wx', () => s.weather),
						element('PoP', (i) => Math.max(0, s.pop - i * 10)),
						element('MinT', (i, night) => (night ? s.min : s.min + 2)),
						element('MaxT', (i, night) => (night ? s.max - 4 : s.max)),
						element('CI', () => (s.max >= 26 ? '舒適' : '稍有寒意')),
					],
				})),
			},
		}
	}

	if (dataset === 'stations') {
		return {
			records: {
				Station: seeds.flatMap((s) =>
					['示範站 A', '示範站 B'].map((label, i) => ({
						StationName: `${s.name.slice(0, 2)}${label}`,
						ObsTime: { DateTime: demoIso(hourStart) },
						GeoInfo: { CountyName: s.name, TownName: i ? '山區' : '市區', StationAltitude: i ? '650' : '12' },
						WeatherElement: { Weather: s.weather.slice(0, 2), AirTemperature: String((s.min + s.max) / 2 - i * 3.5), RelativeHumidity: String(65 + s.pop / 5), WindSpeed: String(2.4 + i), Now: { Precipitation: s.pop >= 60 ? '1.5' : '0.0' } },
					})),
				),
			},
		}
	}

	const wrap = (WeatherElement) => ({ records: { Locations: [{ Location: [{ LocationName: county, WeatherElement }] }] } })

	if (dataset === 'hourly') {
		const tempAt = (ms) => {
			const wave = Math.cos(((taipeiHour(new Date(ms)) - 14) / 24) * 2 * Math.PI)
			return Math.round((seed.min + seed.max) / 2 + (wave * (seed.max - seed.min)) / 2)
		}
		const hours = Array.from({ length: 72 }, (_, i) => hourStart + i * HOUR)
		const slot0 = Math.floor(hourStart / (3 * HOUR)) * 3 * HOUR
		const slots = Array.from({ length: 25 }, (_, i) => slot0 + i * 3 * HOUR)
		const point = (ElementName, fn) => ({ ElementName, Time: hours.map((ms) => ({ DataTime: demoIso(ms), ElementValue: [fn(ms)] })) })
		const range = (ElementName, fn) => ({ ElementName, Time: slots.map((ms, i) => ({ StartTime: demoIso(ms), EndTime: demoIso(ms + 3 * HOUR), ElementValue: [fn(i)] })) })
		return wrap([
			point('溫度', (ms) => ({ Temperature: String(tempAt(ms)) })),
			point('體感溫度', (ms) => ({ ApparentTemperature: String(tempAt(ms) - (seed.pop >= 50 ? 2 : -1)) })),
			point('相對濕度', () => ({ RelativeHumidity: String(65 + Math.round(seed.pop / 5)) })),
			point('風速', () => ({ WindSpeed: '3', BeaufortScale: '2' })),
			point('風向', () => ({ WindDirection: '東北風' })),
			range('3小時降雨機率', (i) => ({ ProbabilityOfPrecipitation: String(Math.max(0, Math.min(100, seed.pop + [0, 10, -10, -20][i % 4]))) })),
			range('天氣現象', () => ({ Weather: seed.weather, WeatherCode: String(seed.code).padStart(2, '0') })),
		])
	}

	// week
	const slots = Array.from({ length: 14 }, (_, i) => half + i * 12 * HOUR)
	const shift = (i) => [0, 1, 2, 1, -1, -2, 0, 1][Math.floor(i / 2)]
	const range = (ElementName, fn) => ({ ElementName, Time: slots.map((ms, i) => ({ StartTime: demoIso(ms), EndTime: demoIso(ms + 12 * HOUR), ElementValue: [fn(i, isNight(ms))] })) })
	const names = [seed.weather, seed.weather, '多雲', '晴時多雲', '晴天', '多雲短暫雨', '多雲', seed.weather]
	return wrap([
		range('天氣現象', (i) => ({ Weather: names[Math.floor(i / 2)], WeatherCode: '' })),
		range('最低溫度', (i, night) => ({ MinTemperature: String(seed.min + shift(i) + (night ? 0 : 2)) })),
		range('最高溫度', (i, night) => ({ MaxTemperature: String(seed.max + shift(i) - (night ? 4 : 0)) })),
		range('12小時降雨機率', (i) => ({ ProbabilityOfPrecipitation: i < 6 ? String(Math.max(0, seed.pop - i * 10)) : '-' })),
		range('天氣預報綜合描述', (i) => ({ WeatherDescription: `${names[Math.floor(i / 2)]}。溫度攝氏${seed.min + shift(i)}至${seed.max + shift(i)}度。（示範資料）` })),
		{ ElementName: '紫外線指數', Time: slots.filter((ms) => !isNight(ms)).map((ms) => ({ StartTime: demoIso(ms), EndTime: demoIso(ms + 12 * HOUR), ElementValue: [{ UVIndex: seed.pop >= 50 ? '3' : '6' }] })) },
	])
}
