const { canAccess } = require('../../core/tier')
const { colorOf, nameOf } = require('../../config/lines')
const { sortByPinyin } = require('../../core/pinyin-sort')
const { getAsset, getAssetMeta, formatDate } = require('../../core/remote-data')

function loadData() {
  // 优先用云端热更新的数据（getAsset 先读缓存，没有才用包内）
  try {
    const fromCloud = getAsset('busTransfer')
    if (fromCloud && fromCloud.lines && fromCloud.lines.length) return fromCloud
  } catch (e) {
    console.warn('[bus-transfer] 云端数据不可用，使用包内数据', e)
  }
  try {
    return require('../../data/bus-transfer')
  } catch (e) {
    console.error('[bus-transfer] 数据加载失败', e)
    return { lines: [] }
  }
}

Page({
  data: {
    locked: false,
    keyword: '',
    lineTabs: [{ id: 'all', name: '全部线路', color: '#333' }],
    activeLine: 'all',
    list: [],
    stationCount: 0,
    stopCount: 0,
    routeCount: 0,
    updatedAt: '',
    hasData: false,
  },

  onLoad() {
    this.raw = loadData()
    this.buildTabs()
    this.refresh()
  },

  onShow() {
    this.buildTabs()
    this.refresh()
  },

  buildTabs() {
    const lines = (this.raw && this.raw.lines) || []
    const lineTabs = [{ id: 'all', name: '全部线路', color: '#333' }].concat(
      lines.map((l) => ({
        id: l.id,
        name: nameOf(l.id, l.name),
        color: colorOf(l.id, l.color),
      }))
    )
    this.setData({
      lineTabs,
      locked: !canAccess('bus-transfer'),
      updatedAt: formatDate(getAssetMeta('busTransfer').updatedAt) || (this.raw && this.raw.updatedAt) || '',
      hasData: lines.length > 0,
    })
  },

  refresh() {
    const lines = (this.raw && this.raw.lines) || []
    const kw = String(this.data.keyword || '').trim()
    const active = this.data.activeLine || 'all'

    const list = []
    const routeSet = new Set()

    const pushRoutes = (stops) => {
      stops.forEach((s) => (s.routes || []).forEach((r) => routeSet.add(r)))
    }

    if (active === 'all') {
      // 「全部线路」：换乘站合并成一张卡片（如「1号线、2号线 大坪」）
      const groupMap = new Map()

      lines.forEach((line) => {
        ;(line.stations || []).forEach((st) => {
          const stops = st.stops || []
          const stationHit = !kw || st.name.indexOf(kw) >= 0
          const routeHits = kw
            ? stops.filter((s) => (s.routes || []).some((r) => r.indexOf(kw) >= 0))
            : []
          if (!stationHit && !routeHits.length) return

          let g = groupMap.get(st.name)
          if (!g) {
            g = { station: st.name, lines: [], stops: [], seen: new Set(), stationHit: false }
            groupMap.set(st.name, g)
          }
          g.stationHit = g.stationHit || stationHit

          const lineName = nameOf(line.id, line.name)
          if (!g.lines.some((x) => x.id === line.id)) {
            g.lines.push({ id: line.id, name: lineName, color: colorOf(line.id, line.color) })
          }

          const showStops = stationHit ? stops : routeHits
          showStops.forEach((s) => {
            if (g.seen.has(s.stop)) {
              const exist = g.stops.find((x) => x.stop === s.stop)
              if (exist) {
                ;(s.routes || []).forEach((r) => {
                  if (exist.routes.indexOf(r) < 0) exist.routes.push(r)
                })
                if (!exist.remark && s.remark) exist.remark = s.remark
              }
              return
            }
            g.seen.add(s.stop)
            g.stops.push({
              stop: s.stop,
              routes: (s.routes || []).slice(),
              remark: s.remark || '',
              _key: `${st.name}-${s.stop}`,
            })
          })
        })
      })

      groupMap.forEach((g) => {
        pushRoutes(g.stops)
        list.push({
          key: g.station,
          station: g.station,
          lineNames: g.lines.map((x) => x.name).join('、'),
          colors: g.lines.map((x) => x.color),
          stops: g.stops,
          stopTotal: g.stops.length,
          routeTotal: g.stops.reduce((n, s) => n + s.routes.length, 0),
          routeOnly: !g.stationHit && !!kw,
        })
      })
    } else {
      // 单条线路：不做跨线合并
      lines.forEach((line) => {
        if (line.id !== active) return

        ;(line.stations || []).forEach((st) => {
          const stops = st.stops || []
          const stationHit = !kw || st.name.indexOf(kw) >= 0
          const routeHits = kw
            ? stops.filter((s) => (s.routes || []).some((r) => r.indexOf(kw) >= 0))
            : []
          if (!stationHit && !routeHits.length) return

          const showStops = stationHit ? stops : routeHits
          const mapped = showStops.map((s, i) => ({
            stop: s.stop,
            routes: s.routes || [],
            remark: s.remark || '',
            _key: `${line.id}-${st.name}-${i}`,
          }))

          pushRoutes(mapped)

          list.push({
            key: `${line.id}-${st.name}`,
            station: st.name,
            lineNames: nameOf(line.id, line.name),
            colors: [colorOf(line.id, line.color)],
            stops: mapped,
            stopTotal: mapped.length,
            routeTotal: mapped.reduce((n, s) => n + s.routes.length, 0),
            routeOnly: !stationHit && routeHits.length > 0,
          })
        })
      })
    }

    // 全部线路：按站名音序排；单条线路：保持数据原顺序
    const sorted = active === 'all' ? sortByPinyin(list, (x) => x.station) : list

    this.setData({
      list: sorted,
      stationCount: sorted.length,
      stopCount: sorted.reduce((n, x) => n + x.stops.length, 0),
      routeCount: routeSet.size,
    })
  },

  onInput(e) {
    this.setData({ keyword: e.detail.value })
    this.refresh()
  },

  clearKeyword() {
    this.setData({ keyword: '' })
    this.refresh()
  },

  selectLine(e) {
    const id = e.currentTarget.dataset.id
    this.setData({ activeLine: id })
    this.refresh()
  },

  goRecharge() {
    wx.navigateTo({ url: '/pages/recharge/index' })
  },
})
