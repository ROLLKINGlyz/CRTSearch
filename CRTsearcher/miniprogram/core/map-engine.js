const { colorOf, nameOf } = require('../config/lines')

const LINE_NAMES = {
  cq1: '1号线', cq2: '2号线', cq3: '3号线', cq4: '4号线', cq5: '5号线',
  cq6: '6号线', cq7: '7号线', cq8: '8号线', cq9: '9号线', cq10: '10号线',
  cq11: '11号线', cq12: '12号线', cq13: '13号线', cq15: '15号线',
  cq16: '16号线', cq17: '17号线', cq18: '18号线', cq19:'19号线',
  cq20: '20号线', cq21: '21号线', cq23: '23号线', cq24: '24号线',
  cq25: '25号线', cq26: '26号线', cq27: '27号线', cq28: '28号线',
  cq29: '29号线', loop: '环线', cq0: '环线',
  jiangtiao: '江跳线', bitong: '璧铜线', nanchuan: '南川线',qiwan: '綦万线', 
  dazu: '大足线', yongchuan: '永川线', 
}

// 如果你有特定的底层 ID，也可以在这里配置映射
const LINE_DISPLAY_NAMES = {
  cq3_b: '3号线', cq3_k: '3号线',
  cq6_e: '6号线',
  cq12_b: '12号线',
  cq21_b: '21号线',
  cq28_b: '28号线',
  // 国博线：对外显示 21 号线，但保留国博编号，数据换成 guobo 也不会显示成“国博线”
  guobo: '21号线', guobo_line: '21号线', cq21_guobo: '21号线'
  // cq6_east: '6号线', 
  // cq3_branch: '3号线',
}

let _cache = { dataRef: null, stations: null, lines: null, bbox: null }

function getNormalizedName(lineId, rawName) {
  if (LINE_DISPLAY_NAMES[lineId]) return LINE_DISPLAY_NAMES[lineId]
  // 优先用统一的线路注册表（config/lines.js）
  const registryName = nameOf(lineId, '')
  if (registryName) return registryName

  let name = LINE_NAMES[lineId] || rawName || lineId
  const match = name.match(/(\d+号线)/)
  if (match) return match[1]
  if (name.includes('环线')) return '环线'
  if (name.includes('江跳线')) return '江跳线'
  name = name.replace(/\s*[(（][^)）]*[)）]/, '')
  name = name.replace(/支线|快线|交路|主线|东段|西段|南段|北段|段/g, '')
  return name.trim()
}

function ensureBase(data) {
  if (!data || !data.stations || !data.lines) {
    return { stations: [], lines: {}, bbox: { minX: 0, minY: 0, maxX: 100, maxY: 100 } }
  }
  if (_cache.dataRef === data && _cache.stations) return _cache
  
  const stations = []
  const stationMap = {}
  
  Object.keys(data.stations).forEach(name => {
    const coords = data.stations[name]
    const lines = []
    
    data.lines.forEach(line => {
      if (line.path.includes(name)) {
        const displayName = getNormalizedName(line.id, line.name)
        // ★ 修复：保留底层的真实 lineId，并新增 displayName
        if (!lines.some(l => l.lineId === line.id)) {
          lines.push({ lineId: line.id, displayName: displayName, color: colorOf(line.id, line.color) })
        }
      }
    })

    const st = {
      name,
      x: coords.x,
      y: coords.y,
      lines,
      transferCount: lines.length
    }
    stations.push(st)
    stationMap[name] = st
  })

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  stations.forEach((s) => {
    if (s.x < minX) minX = s.x
    if (s.x > maxX) maxX = s.x
    if (s.y < minY) minY = s.y
    if (s.y > maxY) maxY = s.y
  })
  if (!isFinite(minX)) { minX = 0; maxX = 1; minY = 0; maxY = 1 }

  const linesMap = {}
  data.lines.forEach(line => {
    const displayName = getNormalizedName(line.id, line.name)
    // 颜色统一走 config/lines.js，network_data 里没写的线路也能有官方色
    const color = colorOf(line.id, line.color)
    linesMap[line.id] = {
      lineId: line.id,
      displayName: displayName,
      color: color,
      stations: line.path.map(name => stationMap[name]).filter(Boolean),
      isLoop: line.id === 'loop' || line.id === 'cq0' || displayName === '环线',
    }
  })

    // 共线段的分组（同一对相邻站被多条线路经过）
  const segmentGroups = {}
  Object.values(linesMap).forEach((line) => {
    const pts = line.stations
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i]
      const b = pts[i + 1]
      if (!a || !b) continue
      const k = segKey(a.name, b.name)
      if (!segmentGroups[k]) segmentGroups[k] = []
      if (segmentGroups[k].indexOf(line.lineId) < 0) segmentGroups[k].push(line.lineId)
    }
  })
  Object.keys(segmentGroups).forEach((k) => segmentGroups[k].sort())

  _cache = { dataRef: data, stations, lines: linesMap, segmentGroups, bbox: { minX, minY, maxX, maxY } }
  return _cache
}

function createLayout(data, width, height, opts = {}) {
  const base = ensureBase(data)
  const scaleBase = opts.scale || 1
  const offsetX = opts.offsetX || 0
  const offsetY = opts.offsetY || 0
  const pad = 24
  const bw = Math.max(base.bbox.maxX - base.bbox.minX, 1)
  const bh = Math.max(base.bbox.maxY - base.bbox.minY, 1)
  
  const fit = Math.max((width - pad * 2) / bw, (height - pad * 2) / bh)
  const scale = fit * scaleBase
  const cx = (base.bbox.minX + base.bbox.maxX) / 2
  const cy = (base.bbox.minY + base.bbox.maxY) / 2
  const tx = (x) => (x - cx) * scale + width / 2 + offsetX
  const ty = (y) => (y - cy) * scale + height / 2 + offsetY
  
  return { stations: base.stations, lines: base.lines, segmentGroups: base.segmentGroups || {}, tx, ty, scale, width, height }
}

const GRAY_COLOR = '#888888'   // 未开通区间
const BLUE_COLOR = '#0057B6'   // 刷蓝（PT 2935C）

// ================= 共线段平行偏移 =================
// 两条线路经过同一对相邻站时，各自往一侧平移，避免完全重叠。
// 侧向由「站名字典序」确定一个固定方向，所以不管线路朝哪边走，A 线始终在同一侧。

// 平行线间距（屏幕像素）。拐点处会做平滑过渡，实际视觉间距约为该值的一半
const PARALLEL_GAP = 8

function segKey(a, b) {
  return a < b ? a + '|' + b : b + '|' + a
}

function segOffsetVector(line, a, b, groups, gap) {
  const ids = groups[segKey(a.name, b.name)]
  if (!ids || ids.length < 2) return { x: 0, y: 0 }
  const idx = ids.indexOf(line.lineId)
  if (idx < 0) return { x: 0, y: 0 }

  const amount = (idx - (ids.length - 1) / 2) * gap
  // 用固定的站点顺序算方向，保证同一条线始终在同一侧
  let p = a
  let q = b
  if (a.name > b.name) { p = b; q = a }

  const dx = q.x - p.x
  const dy = q.y - p.y
  const len = Math.sqrt(dx * dx + dy * dy) || 1
  return { x: (-dy / len) * amount, y: (dx / len) * amount }
}

// 每个站点取相邻两段偏移的平均值，保证折线在拐点处仍然连贯
function computeVertexOffsets(line, groups, gap) {
  const pts = line.stations
  const n = pts.length
  if (n < 2) return []
  const segCount = line.isLoop ? n : n - 1

  const segs = []
  for (let i = 0; i < segCount; i++) {
    segs.push(segOffsetVector(line, pts[i], pts[(i + 1) % n], groups || {}, gap))
  }

  const verts = []
  for (let i = 0; i < n; i++) {
    let prev = null
    let next = null
    if (line.isLoop) {
      prev = segs[(i - 1 + n) % n]
      next = segs[i % n]
    } else {
      prev = i > 0 ? segs[i - 1] : null
      next = i < n - 1 ? segs[i] : null
    }
    let vx = 0
    let vy = 0
    let c = 0
    if (prev) { vx += prev.x; vy += prev.y; c++ }
    if (next) { vx += next.x; vy += next.y; c++ }
    verts.push(c ? { x: vx / c, y: vy / c } : { x: 0, y: 0 })
  }
  return verts
}
// 按区间逐段绘制，便于把未开通的那几段单独涂灰
function drawLineSegments(ctx, layout, line, opts) {
  const pts = line.stations
  if (pts.length < 2) return

  const graySet = opts.graySet
  const n = pts.length
  const last = opts.loop ? n : n - 1

  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.globalAlpha = opts.alpha

  for (let i = 0; i < last; i++) {
    const a = pts[i]
    const b = pts[(i + 1) % n]
    if (!a || !b) continue
    ctx.beginPath()
    ctx.strokeStyle = graySet && graySet.has(i) ? GRAY_COLOR : opts.color
    ctx.lineWidth = opts.width
    const oa = opts.offsets && opts.offsets[i] ? opts.offsets[i] : null
    const ob = opts.offsets && opts.offsets[(i + 1) % n] ? opts.offsets[(i + 1) % n] : null
    ctx.moveTo(layout.tx(a.x) + (oa ? oa.x : 0), layout.ty(a.y) + (oa ? oa.y : 0))
    ctx.lineTo(layout.tx(b.x) + (ob ? ob.x : 0), layout.ty(b.y) + (ob ? ob.y : 0))
    ctx.stroke()
  }

  ctx.globalAlpha = 1
}

function drawStation(ctx, layout, s, color) {
  const x = layout.tx(s.x)
  const y = layout.ty(s.y)
  ctx.beginPath()
  ctx.fillStyle = '#fff'
  ctx.strokeStyle = s.transferCount > 1 ? '#333' : color
  ctx.lineWidth = s.transferCount > 1 ? 2 : 1.5
  ctx.arc(x, y, s.transferCount > 1 ? 5 : 3.5, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
}

function drawStationLabel(ctx, layout, s) {
  const x = layout.tx(s.x)
  const y = layout.ty(s.y)
  ctx.font = '10px sans-serif'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 2
  ctx.strokeText(s.name, x + 6, y + 6)
  ctx.fillStyle = '#333333'
  ctx.fillText(s.name, x + 6, y + 6)
}

function draw(ctx, layout, opts = {}) {
  const activeLineId = opts.activeLineId || null // 这里传入的是合并后的显示名，如 "6号线"
  const blue = !!opts.blue               // 刷蓝：全部线路用 2935C
  const markUnopened = !!opts.markUnopened // 未开通：指定区间涂灰
  const unopened = opts.unopened || {}

  ctx.clearRect(0, 0, layout.width, layout.height)

  const isLineActive = (line) => {
    if (!activeLineId) return true
    if (line.lineId === activeLineId) return true
    return line.displayName === activeLineId
  }

  Object.values(layout.lines).forEach((line) => {
    const active = isLineActive(line)
    drawLineSegments(ctx, layout, line, {
      color: blue ? BLUE_COLOR : line.color,
      width: active ? (activeLineId ? 3.5 : 2.5) : 1.2,
      alpha: active ? 1 : 0.1,
      graySet: markUnopened ? unopened[line.lineId] : null,
      loop: line.isLoop,
      offsets: computeVertexOffsets(line, layout.segmentGroups, PARALLEL_GAP),
    })
  })

  // 联络线：灰色虚线（不参与线网统计）
  const findStation = (name) => {
    if (!name) return null
    if (Array.isArray(layout.stations)) return layout.stations.find((s) => s && s.name === name) || null
    return layout.stations[name] || null
  }
  ;(opts.links || []).forEach((lk) => {
    const a = findStation(lk.from)
    const b = findStation(lk.to)
    if (!a || !b) return
    ctx.save()
    ctx.setLineDash([6, 5])
    ctx.strokeStyle = '#a4aab4'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(layout.tx(a.x), layout.ty(a.y))
    ctx.lineTo(layout.tx(b.x), layout.ty(b.y))
    ctx.stroke()
    ctx.restore()
  })
  const drawn = new Set()
  const closedDots = opts.closedDots || {}
  Object.values(layout.lines).forEach((line) => {
    if (!isLineActive(line)) return
    const graySet = markUnopened ? unopened[line.lineId] : null
    const closedSet = markUnopened ? closedDots[line.lineId] : null
    line.stations.forEach((s, i) => {
      if (!s || drawn.has(s.name)) return
      drawn.add(s.name)
      // 区间整段未开通时站点跟着灰；单个非换乘站未开通也把圆点画灰
      const segGray = graySet && (graySet.has(i) || graySet.has(i - 1))
      const dotGray = closedSet && closedSet.has(i) && (s.transferCount || 0) <= 1
      drawStation(ctx, layout, s, (segGray || dotGray) ? GRAY_COLOR : (blue ? BLUE_COLOR : line.color))
    })
  })

  if (activeLineId) {
    const activeStations = new Set()
    Object.values(layout.lines).forEach((line) => {
      if (isLineActive(line)) {
        line.stations.forEach(s => { if (s) activeStations.add(s) })
      }
    })
    activeStations.forEach(s => drawStationLabel(ctx, layout, s))
  }
}

function hitTest(layout, px, py, radius = 20) {
  let best = null
  let bd = radius * radius
  layout.stations.forEach((s) => {
    const x = layout.tx(s.x)
    const y = layout.ty(s.y)
    const d = (x - px) ** 2 + (y - py) ** 2
    if (d < bd) { bd = d; best = s }
  })
  return best
}

function lineSortKey(name) {
  if (name === '环线' || name === 'loop') return 0
  const match = name.match(/\d+/)
  return match ? Number(match[0]) : 999
}

function getLineList(data) {
  const base = ensureBase(data)
  const groups = {}
  
  Object.values(base.lines).forEach((line) => {
    if (line.stations.length < 2) return
    const name = line.displayName
    if (!groups[name]) {
      groups[name] = { id: name, name: name, color: line.color }
    }
  })
  
  return Object.values(groups).sort((a, b) => lineSortKey(a.name) - lineSortKey(b.name))
}

module.exports = {
  createLayout,
  draw,
  hitTest,
  getLineList,
  getNormalizedName,
  getLineColor: (lineId, fallback) => colorOf(lineId, fallback),
  _segKey: segKey,
  _PARALLEL_GAP: PARALLEL_GAP,
  _segOffsetVector: segOffsetVector,
  _computeVertexOffsets: computeVertexOffsets,
  LINE_NAMES,
  LINE_DISPLAY_NAMES,
}
