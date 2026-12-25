const engine = require('../../core/map-engine')
const tier = require('../../core/tier')
const { getAsset } = require('../../core/remote-data')
const { colorOf, normalizeId } = require('../../config/lines')
const { stageOf, stageRange, progressOf } = require('../../config/progress')

function loadBusData() {
  // 优先用云端热更新的版本（getAsset 会先读缓存，没有再用包内数据）
  try {
    const fromCloud = getAsset('busTransfer')
    if (fromCloud && fromCloud.lines && fromCloud.lines.length) return fromCloud
  } catch (e) {
    console.warn('[future-map] 云端公交换乘数据不可用，使用包内数据', e)
  }
  try {
    return require('../../data/bus-transfer')
  } catch (e) {
    console.error('[future-map] 公交换乘数据加载失败', e)
    return { lines: [] }
  }
}

// 安全读云端缓存 / 包内兜底
function getAssetSafe(key) {
  try {
    return getAsset(key) || null
  } catch (e) {
    console.error('[future-map] 读取数据失败', key, e)
    return null
  }
}

// 左侧竖排用的短名：1号线 → 1，环线 → 环，江跳线 → 江跳
function shortNameOf(name) {
  const s = String(name || '')
  if (s.indexOf('环线') >= 0) return '环'
  if (s.indexOf('号线') >= 0) return s.replace('号线', '')
  return s.replace(/线$/, '') || s
}

// #RRGGBB → rgba()，用来做亚克力描边
function hexToRgba(hex, alpha) {
  const h = String(hex || '').replace('#', '')
  if (h.length !== 6) return 'rgba(255,255,255,' + alpha + ')'
  const r = parseInt(h.slice(0, 2), 16)
  const g = parseInt(h.slice(2, 4), 16)
  const b = parseInt(h.slice(4, 6), 16)
  return 'rgba(' + r + ',' + g + ',' + b + ',' + alpha + ')'
}

// 把工点条目换算成新版卡片需要的字段（阶段、折算进度、阶段内完成度）
function withProgress(item) {
  const stage = item.stage || stageOf(item.status)
  const computed = progressOf(item.status, item.stagePercent, item.type)
  const raw =
    item.progress === undefined || item.progress === null || item.progress === ''
      ? null
      : Number(item.progress)
  const pct = computed !== null ? computed : (raw === null || !isFinite(raw) ? null : raw)

  let stagePct = null
  const v = Number(item.stagePercent)
  if (isFinite(v)) {
    stagePct = Math.round(v > 1 ? v : v * 100)
  } else {
    const range = stageRange(stage, item.type)
    // 固定值节点（洞通/轨通/电通/封顶…）没填百分比时视为已完成，其余按阶段中点 50%
    if (range && range.from === range.to) stagePct = 100
    else if (stage) stagePct = 50
  }

  return { stage, pct, stagePct }
}

Page({
  data: {
    // 期次前缀（显示在概率前面），可改「第五期建设」「第六期建设」
    probPrefix: '第五期建设',
    lineOptions: [],
    activeKey: 'all',
    detailVisible: false,
    selectedStation: null,
    canvasError: '',
    panelStyle: 'transform: translateY(100%);',
    panelDragging: false,
    panelBodyMax: 320,
    // 画布快照：原生 canvas 层级最高，z-index 盖不住，
    // 打开面板时把真画布挪出屏幕，用它的截图当背景（可模糊），关闭后再挪回来
    snapshot: '',
    canvasParked: false,
    tierLevel: 0,
    // 线网图两个开关
    blueMode: false,
    unopenedMode: false,
  },

  onLoad() {
    const app = getApp()
    let data = (app && app.globalData && app.globalData.network) || null
    if (!data || !data.stations) {
      try { data = getAsset('network') } catch (e) {}
    }

    // 面板最高半个屏幕
    let winH = 667
    try {
      const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()
      if (info && info.windowHeight) winH = info.windowHeight
    } catch (e) {}
    this.setData({ panelBodyMax: Math.max(180, Math.round(winH * 0.5 - 96)) })

    if (!data || !data.stations || Object.keys(data.stations).length === 0) {
      this.setData({ canvasError: '线网数据为空，请检查云端 network 数据或包内 network_data.js' })
      this.networkData = { stations: {}, lines: [] }
      return
    }

    this.networkData = data
    this.activeLineId = null
    this.scaleBase = 1.8
    this.offsetX = 0
    this.offsetY = 0

    const lines = engine.getLineList(this.networkData)
    const opts = lines.map((l) => {
      const color = colorOf(l.id, l.color)
      return {
        id: l.id,
        name: l.name,
        color: color,
        short: shortNameOf(l.name),
        // 亚克力描边：线路色调淡一点，避免压过毛玻璃底
        borderSoft: hexToRgba(color, 0.55),
      }
    })
    this.setData({
      lineOptions: [{
        id: 'all',
        name: '全部线路',
        color: '#1f2329',
        short: '全',
        borderSoft: 'rgba(31,35,41,0.45)',
      }].concat(opts),
    })

    // 预先算好哪些区间属于未开通（在建 + 远期），以及哪些单站需要画灰点
    const unopened = this.buildUnopenedMap()
    this.unopenedMap = unopened.segments
    this.closedDots = unopened.dots
  },

  onReady() {
    setTimeout(() => { this.initCanvas() }, 200)
  },

  onShow() {
    this.setData({ tierLevel: tier.getEffectiveTier() })
  },

  onUnload() {
    if (this._unparkTimer) clearTimeout(this._unparkTimer)
  },

  initCanvas() {
    const query = wx.createSelectorQuery().in(this)
    query.select('#netCanvas').fields({ node: true, size: true }).exec((res) => {
        const info = res && res[0]
        if (!info || !info.node) {
          if (this._canvasRetry < 5) {
            this._canvasRetry = (this._canvasRetry || 0) + 1
            setTimeout(() => this.initCanvas(), 200)
          } else {
            this.setData({ canvasError: 'Canvas 初始化失败' })
          }
          return
        }
        const { node, width, height } = info
        const dpr = (wx.getWindowInfo ? wx.getWindowInfo().pixelRatio : wx.getSystemInfoSync().pixelRatio) || 2
        node.width = width * dpr
        node.height = height * dpr
        const ctx = node.getContext('2d')
        ctx.scale(dpr, dpr)
        this.canvas = node
        this.ctx = ctx
        this.cw = width
        this.ch = height
        this.setData({ canvasError: '' })
        this.redraw()
      })
  },

  redraw() {
    if (!this.ctx) return
    const layout = engine.createLayout(this.networkData, this.cw, this.ch, {
      scale: this.scaleBase,
      offsetX: this.offsetX,
      offsetY: this.offsetY,
    })
    this.layout = layout

    // 联络线（灰色虚线）：来自建设动态里独立的 link 组
    const links = []
    try {
      const cons = getAssetSafe('construction') || { lines: [] }
      const linkLine = (cons.lines || []).find((l) => l.id === 'link')
      ;((linkLine && linkLine.items) || []).forEach((i) => {
        if (i.from && i.to) links.push({ from: i.from, to: i.to })
      })
    } catch (e) {}

    engine.draw(this.ctx, layout, {
      activeLineId: this.activeLineId,
      blue: this.data.blueMode,
      markUnopened: this.data.unopenedMode,
      unopened: this.unopenedMap,
      closedDots: this.closedDots,
      links,
    })
  },

  // ---- 线网图开关：刷蓝 / 未开通 ----
  toggleBlue() {
    this.setData({ blueMode: !this.data.blueMode })
    this.redraw()
  },

  toggleUnopened() {
    this.setData({ unopenedMode: !this.data.unopenedMode })
    this.redraw()
  },

  // 算出「未开通」的区间索引：{ 线路ID: Set(区间起点下标) }
  buildUnopenedMap() {
    const map = {}
    const netLines = (this.networkData && this.networkData.lines) || []

    const clean = (n) => String(n == null ? '' : n).replace(/站$/, '').trim()

    const idxOf = {}
    netLines.forEach((l) => {
      const m = {}
      ;(l.path || []).forEach((name, i) => { m[clean(name)] = i })
      idxOf[l.id] = m
    })

    const mark = (lineId, lo, hi) => {
      if (!map[lineId]) map[lineId] = new Set()
      for (let i = lo; i < hi; i++) map[lineId].add(i)
    }

    const markRange = (lineId, aName, bName) => {
      const m = idxOf[lineId]
      if (!m) return
      const a = m[clean(aName)]
      const b = m[clean(bName)]
      if (a === undefined || b === undefined || a === b) return
      mark(lineId, Math.min(a, b), Math.max(a, b))
    }

    // 1. 在建区间（已运营的不算）
    const cons = getAssetSafe('construction') || { lines: [] }
    ;(cons.lines || []).forEach((l) => {
      ;(l.items || []).forEach((it) => {
        if (it.type !== 'section') return
        if (it.status && it.status.indexOf('已运营') >= 0) return
        markRange(l.id, it.from, it.to)
      })
    })

    // 2. 整体进度里的分段（scope 形如「井口至曾家」）
    const overall = getAssetSafe('constructionOverall') || { lines: [] }
    ;(overall.lines || []).forEach((l) => {
      ;(l.phases || []).forEach((p) => {
        const parts = String(p.scope || '').split('至')
        if (parts.length === 2) markRange(l.id, parts[0], parts[1])
      })
    })

    // 3. 远期区间（range 形如「重庆西至金渝」）
    const plans = getAssetSafe('futurePlans') || { lines: [] }
    ;(plans.lines || []).forEach((l) => {
      ;(l.items || []).forEach((it) => {
        if (it.type !== 'section') return
        const parts = String(it.range || '').split('至')
        if (parts.length === 2) markRange(l.id, parts[0], parts[1])
      })
    })

    // 3.5 线路自带 closed 字段（新增线路时只要在数据里写好，代码不用动）
    netLines.forEach((l) => {
      ;(l.closed || []).forEach((pair) => {
        if (!pair || pair.length < 2) return
        markRange(l.id, pair[0], pair[1])
      })
    })

    // 3.6 全局补充表（config/unopened.js），优先级最高，用来兜底修正
    let extraUnopened = {}
    try { extraUnopened = require('../../config/unopened') } catch (e) { extraUnopened = {} }
    Object.keys(extraUnopened || {}).forEach((lineId) => {
      ;(extraUnopened[lineId] || []).forEach((pair) => {
        if (!pair || pair.length < 2) return
        markRange(lineId, pair[0], pair[1])
      })
    })

    // 4. 单个站点未开通：按线路分别记，避免同名换乘站串线
    //    （比如 15 号线的陈家桥未开通，不等于 1 号线的陈家桥也关闭）
    const closedByLine = {}
    const addClosed = (lineId, name) => {
      if (!closedByLine[lineId]) closedByLine[lineId] = {}
      closedByLine[lineId][clean(name)] = true
    }
    ;(cons.lines || []).forEach((l) => {
      ;(l.items || []).forEach((it) => {
        if (it.type !== 'station') return
        if (it.status === '已运营' || it.progress >= 100) return
        addClosed(l.id, it.name)
      })
    })
    ;(plans.lines || []).forEach((l) => {
      ;(l.items || []).forEach((it) => {
        if (it.type !== 'station') return
        addClosed(l.id, it.range)
      })
    })

    // 5. 同一条线上相邻两站都没开通 → 这段区间算未开通
    netLines.forEach((l) => {
      const closed = closedByLine[l.id]
      if (!closed) return
      const path = l.path || []
      for (let i = 0; i < path.length - 1; i++) {
        if (closed[clean(path[i])] && closed[clean(path[i + 1])]) {
          mark(l.id, i, i + 1)
        }
      }
    })

    // 6. 整条线都没开通（历史里没有、也没有已运营站）
    const history = getAssetSafe('history') || { lines: [] }
    const historyIds = new Set((history.lines || []).map((l) => normalizeId(l.id) || l.id))
    const hasOpenStation = {}
    ;(cons.lines || []).forEach((l) => {
      ;(l.items || []).forEach((it) => {
        if (it.type === 'station' && (it.status === '已运营' || it.progress >= 100)) {
          hasOpenStation[normalizeId(l.id) || l.id] = true
        }
      })
    })
    netLines.forEach((l) => {
      const canonical = normalizeId(l.id) || l.id
      if (historyIds.has(canonical) || hasOpenStation[canonical]) return
      const n = (l.path || []).length
      if (n > 1) mark(l.id, 0, n - 1)
    })

    // 7. 未开通的单个车站：只把圆点画灰（区间不动，换乘通道等通道类工点不计）
    const dotMap = {}
    const addDot = (lineId, name) => {
      const m = idxOf[lineId]
      if (!m) return
      const i = m[clean(name)]
      if (i === undefined) return
      if (!dotMap[lineId]) dotMap[lineId] = new Set()
      dotMap[lineId].add(i)
    }
    ;(cons.lines || []).forEach((l) => {
      ;(l.items || []).forEach((it) => {
        if (it.type !== 'station') return
        if (it.status === '已运营' || it.progress >= 100) return
        addDot(l.id, it.name)
      })
    })
    ;(plans.lines || []).forEach((l) => {
      ;(l.items || []).forEach((it) => {
        if (it.type !== 'station') return
        addDot(l.id, it.range)
      })
    })

    return { segments: map, dots: dotMap }
  },

  // 把当前画面截成图片，替代原生 canvas 做底图
  captureSnapshot(cb) {
    const done = () => { if (typeof cb === 'function') cb() }

    if (!this.canvas || typeof wx.canvasToTempFilePath !== 'function') {
      this.setData({ canvasParked: true })
      done()
      return
    }

    wx.canvasToTempFilePath({
      canvas: this.canvas,
      fileType: 'png',
      success: (res) => {
        this.setData({ snapshot: res.tempFilePath, canvasParked: true })
        done()
      },
      fail: (e) => {
        console.warn('[future-map] 截取画布失败，直接用遮罩', e)
        this.setData({ canvasParked: true })
        done()
      },
    }, this)
  },

  // 打开面板：先截屏并把真画布移出屏幕，再抬起面板
  openPanel() {
    if (this._opening) return
    this._opening = true

    const show = () => {
      this._opening = false
      this.setData({
        detailVisible: true,
        panelDragging: false,
        panelStyle: 'transform: translateY(0px);',
        tierLevel: tier.getEffectiveTier(),
      })
    }

    this.captureSnapshot(show)
  },

  closePanel() {
    if (!this.data.detailVisible) return

    this.setData({
      detailVisible: false,
      panelDragging: false,
      panelStyle: 'transform: translateY(100%);',
    })

    // 等面板滑出屏幕后再把真画布放回来，避免中途又被原生图层顶上来
    if (this._unparkTimer) clearTimeout(this._unparkTimer)
    this._unparkTimer = setTimeout(() => {
      this.setData({ snapshot: '', canvasParked: false }, () => {
        // 保险：个别机型移出屏幕期间会清空画布，这里补画一次（重绘，不是重建）
        this.redraw()
      })
    }, 320)
  },

  // ---- 面板下拉 ----
  onPanelTouchStart(e) {
    this._dragStartY = e.touches[0].clientY
    this._dragOffset = 0
    this.setData({ panelDragging: true })
  },

  onPanelTouchMove(e) {
    if (this._dragStartY === undefined) return
    const dy = e.touches[0].clientY - this._dragStartY
    this._dragOffset = Math.max(0, dy)
    this.setData({
      panelStyle: `transform: translateY(${this._dragOffset}px);`,
    })
  },

  onPanelTouchEnd() {
    const offset = this._dragOffset || 0
    this._dragStartY = undefined
    this._dragOffset = 0

    if (offset > 90) {
      this.closePanel()
    } else {
      this.setData({
        panelDragging: false,
        panelStyle: 'transform: translateY(0px);',
      })
    }
  },

  goRecharge() {
    wx.navigateTo({ url: '/pages/recharge/index' })
  },

  selectLine(e) {
    const key = e.currentTarget.dataset.key
    this.activeLineId = key === 'all' ? null : key
    this.setData({ activeKey: key })
    if (this.data.detailVisible) {
      this.closePanel()
    } else {
      this.offsetX = 0
      this.offsetY = 0
      this.redraw()
    }
  },

  zoomIn() { this.scaleBase = Math.min(this.scaleBase + 0.3, 6); this.redraw() },
  zoomOut() { this.scaleBase = Math.max(this.scaleBase - 0.3, 0.6); this.redraw() },
  resetView() { this.scaleBase = 1.8; this.offsetX = 0; this.offsetY = 0; this.redraw() },

  onTouchStart(e) {
    if (this.data.detailVisible) return
    if (e.touches.length === 1) {
      this._last = { x: e.touches[0].x, y: e.touches[0].y }
      this._moved = false
    }
  },

  onTouchMove(e) {
    if (this.data.detailVisible) return
    if (e.touches.length === 1 && this._last) {
      const dx = e.touches[0].x - this._last.x
      const dy = e.touches[0].y - this._last.y
      this.offsetX += dx
      this.offsetY += dy
      this._last = { x: e.touches[0].x, y: e.touches[0].y }
      this._moved = true
      this.redraw()
    }
  },

  onTouchEnd(e) {
    if (this.data.detailVisible) return
    if (!this._moved && this.layout) {
      const t = e.changedTouches[0]
      const s = engine.hitTest(this.layout, t.x, t.y)

      if (!s) {
        this.closePanel()
        this._last = null
        return
      }

      // 免费用户也能打开面板，只是历史/远期/公交按档位锁
      let stationsData = { lines: [] }
      let historyData = { lines: [] }
      let plansData = { lines: [] }
      try { stationsData = getAsset('construction') || { lines: [] } } catch (e) {}
      try { historyData = getAsset('history') || { lines: [] } } catch (e) {}
      try { plansData = getAsset('futurePlans') || { lines: [] } } catch (e) {}

      // 站点所属线路标签：名称 + 统一线路色
      const lineTags = []
      const seenNames = new Set()
      s.lines.forEach((l) => {
        const displayName = l.displayName || engine.getNormalizedName(l.lineId)
        if (seenNames.has(displayName)) return
        seenNames.add(displayName)
        lineTags.push({ name: displayName, color: colorOf(l.lineId, l.color) })
      })

      const sNameClean = s.name.replace('站', '').trim()

      let progressInfos = []
      let historyInfos = []
      let futureLines = []

      for (const line of s.lines) {
        const lineId = line.lineId
        const displayName = line.displayName || engine.getNormalizedName(lineId)
        const lineColor = colorOf(lineId, line.color)
        let hasConstructionOrHistory = false // 用于判断是否还要去查远期

        // 1. 查在建 (有就加，不受历史影响；兼容换乘通道类型)
        let lineData = stationsData.lines.find(l => l.id === lineId)
        if (!lineData) lineData = stationsData.lines.find(l => l.id === displayName || l.name === displayName)

        if (lineData) {
          const item = lineData.items.find(i => {
            if (i.type !== 'station' && i.type !== 'channel' && i.type !== 'section') return false
            const inameClean = (i.name || '').replace('站', '').trim()
            return i.name === s.name || inameClean === sNameClean
          })
          if (item) {
            if (!progressInfos.some(p => p.lineName === displayName && p.name === item.name && p.remark === item.remark)) {
              progressInfos.push({ lineName: displayName, color: lineColor, ...item, ...withProgress(item) })
            }
            hasConstructionOrHistory = true
          }
        }

        // 2. 查历史 (有就加，不受在建影响)
        let hLineData = historyData.lines.find(l => l.id === lineId)
        if (!hLineData) hLineData = historyData.lines.find(l => l.id === displayName || l.name === displayName)

        if (hLineData) {
          const hItem = hLineData.items.find(i => {
            const iname = i.name || i.station
            if (!iname) return false
            const inameClean = iname.replace('站', '').trim()
            return iname === s.name || inameClean === sNameClean
          })
          if (hItem) {
            if (!historyInfos.some(h => h.lineName === displayName)) {
              historyInfos.push({ lineName: displayName, color: lineColor, ...hItem })
            }
            hasConstructionOrHistory = true
          }
        }

        // 3. 查远期 (只有在该线路既无在建也无历史时，才判定为远期)
        if (!hasConstructionOrHistory) {
          let planLineData = plansData.lines.find(l => l.id === lineId)
          if (!planLineData) planLineData = plansData.lines.find(l => l.name === displayName)
          let planItem = null
          if (planLineData) {
            planItem = planLineData.items.find(i => i.type === 'station' && i.range === s.name)
          }

          if (!futureLines.some(f => f.name === displayName)) {
            futureLines.push({ name: displayName, color: lineColor, planInfo: planItem })
          }
        }
      }

      // 3.5 联络线：独立成组，只在该站是联络线端点时显示（不计入线路统计）
      const linkLine = (stationsData.lines || []).find((l) => l.id === 'link')
      if (linkLine) {
        ;(linkLine.items || []).forEach((i) => {
          const a = String(i.from || '').replace('站', '').trim()
          const b = String(i.to || '').replace('站', '').trim()
          if (a !== sNameClean && b !== sNameClean) return
          if (progressInfos.some((p) => p.name === i.name && p.lineName === '联络线')) return
          progressInfos.push({
            lineName: '联络线',
            color: linkLine.color || '#7c3aed',
            ...i,
            ...withProgress(i),
          })
        })
      }

      // 4. 查公交换乘（fansplus）
      const busInfo = this.getBusInfo(s.name, sNameClean)

      const level = tier.getEffectiveTier()

      this.setData({
        tierLevel: level,
        selectedStation: {
          name: s.name,
          lineNames: lineTags,
          progressInfos,
          historyInfos,
          futureLines,
          busInfo,
          // 历史开通与远期站点：fans 及以上
          historyLocked: level < 1,
          futureLocked: level < 1,
          // 公交换乘：fansplus
          busLocked: level < 2,
        },
      })
      this.openPanel()
    }
    this._last = null
  },

  // 换乘站（如 1/2 号线大坪）把各线路的公交换乘合并成一份，不重复展示
  getBusInfo(stationName, cleanName) {
    const name = String(stationName || '').trim()
    const clean = String(cleanName || name).replace('站', '').trim()
    const busMap = new Map()

    try {
      const busData = loadBusData()
      ;(busData.lines || []).forEach((bl) => {
        ;(bl.stations || []).forEach((bs) => {
          const bClean = String(bs.name || '').replace('站', '').trim()
          if (bClean !== clean && bs.name !== name) return
          ;(bs.stops || []).forEach((stop) => {
            const key = stop.stop
            if (!key) return
            const exist = busMap.get(key)
            if (exist) {
              // 合并公交线路（去重保序）
              ;(stop.routes || []).forEach((r) => {
                if (exist.routes.indexOf(r) < 0) exist.routes.push(r)
              })
              if (!exist.remark && stop.remark) exist.remark = stop.remark
            } else {
              busMap.set(key, {
                stop: key,
                routes: (stop.routes || []).slice(),
                remark: stop.remark || '',
              })
            }
          })
        })
      })
    } catch (e) {
      console.error('[future-map] 公交换乘查询失败', e)
    }

    return Array.from(busMap.values())
  },

  onCloseDetail() {
    this.closePanel()
  },
})
