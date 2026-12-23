// core/fare.js
const distance = require('./distance')
const { nameOf } = require('../config/lines')

// ================= 市郊线系统 =================
// 每个市郊线是一个独立计价系统，与城轨在「换乘站」衔接
const SYSTEMS = {
  bitong: { label: '璧铜线', transfer: '璧山', lines: ['bitong', '璧铜线'] },
  jiangtiao: { label: '江跳线', transfer: '跳磴', lines: ['jiangtiao', '江跳线'] },
}

// ================= 普通城轨计价 =================
// 0-4 2元；4-8 3元；8-12 4元；12-17 5元；17-23 6元；
// 23-30 7元；30-40 8元；40-55 9元；55以上每20km加1元，无封顶。
function calcCityFare(km) {
  if (km <= 0) return 0
  if (km <= 4) return 2
  if (km <= 8) return 3
  if (km <= 12) return 4
  if (km <= 17) return 5
  if (km <= 23) return 6
  if (km <= 30) return 7
  if (km <= 40) return 8
  if (km <= 55) return 9
  return 9 + Math.ceil((km - 55) / 20)
}

// 璧铜线：0.4 元/公里，起步 2 元，四舍五入，最高 15 元
function calcBitongFare(km) {
  if (km <= 0) return 0
  return Math.min(15, Math.max(2, Math.round(km * 0.4)))
}

// 江跳线：起步 2 元，最高 9 元
function calcJiangtiaoFare(km) {
  if (km <= 0) return 0
  return Math.min(9, Math.max(2, Math.round(km * 0.35)))
}

const CALC = {
  bitong: calcBitongFare,
  jiangtiao: calcJiangtiaoFare,
  city: calcCityFare,
}

// 站点属于哪个市郊系统（不在市郊线返回空）
function systemOf(station) {
  const lines = distance.getStationLines(station)
  for (const key of Object.keys(SYSTEMS)) {
    if (lines.some((l) => SYSTEMS[key].lines.includes(l))) return key
  }
  return ''
}

function addLeg(legs, label, from, to, kind) {
  if (!from || !to || from === to) return
  const r = distance.getKm(from, to)
  if (r.km == null || !(r.km > 0)) return
  legs.push({
    label,
    from,
    to,
    km: r.km,
    fare: CALC[kind](r.km),
  })
}

// 计费分段：把行程拆成「市郊线 + 城轨 + 市郊线」
function buildFareLegs(f, t) {
  const s1 = systemOf(f)
  const s2 = systemOf(t)
  const legs = []

  if (s1 && s2 && s1 === s2) {
    // 同一条市郊线内部，直接按市郊计价
    addLeg(legs, SYSTEMS[s1].label, f, t, s1)
    return legs
  }

  if (s1) addLeg(legs, SYSTEMS[s1].label, f, SYSTEMS[s1].transfer, s1)

  const cityFrom = s1 ? SYSTEMS[s1].transfer : f
  const cityTo = s2 ? SYSTEMS[s2].transfer : t
  addLeg(legs, '城轨', cityFrom, cityTo, 'city')

  if (s2) addLeg(legs, SYSTEMS[s2].label, SYSTEMS[s2].transfer, t, s2)

  return legs
}

// 实际走行路径（按线路分段），用于页面底部展示
function buildRouteText(f, t) {
  const path = distance.findPath(f, t)
  if (!path || !path.steps.length) return ''
  const legs = []
  path.steps.forEach((st) => {
    const last = legs[legs.length - 1]
    if (last && last.lineId === st.line) {
      last.to = st.to
      last.km += st.km
    } else {
      legs.push({ lineId: st.line, name: nameOf(st.line, st.line), from: st.from, to: st.to, km: st.km })
    }
  })
  return legs
    .map((l) => `${l.name} ${l.from}→${l.to}`)
    .join('；')
}

function fareBetween(from, to) {
  const f = (from || '').trim()
  const t = (to || '').trim()
  if (!f || !t) return { ok: false, reason: '站名为空' }
  if (f === t) return { ok: false, reason: '起终点不能相同' }

  const legs = buildFareLegs(f, t)
  if (!legs.length) {
    return { ok: false, reason: '无法计算该行程的分段里程，请检查站距数据' }
  }

  const fare = legs.reduce((s, l) => s + l.fare, 0)
  const km = legs.reduce((s, l) => s + l.km, 0)

  const routeText = buildRouteText(f, t)

  let sourceLabel
  if (legs.length === 1) {
    sourceLabel = legs[0].label === '城轨' ? '城市轨道交通' : legs[0].label + '独立计价'
  } else {
    sourceLabel = legs.map((l) => `${l.label} ${l.fare}元`).join(' + ')
  }

  return {
    ok: true,
    km: Math.round(km * 1000) / 1000,
    fare,
    segments: legs,
    routeText,
    sourceLabel,
  }
}

module.exports = {
  calcCityFare,
  calcBitongFare,
  calcJiangtiaoFare,
  fareBetween,
}
