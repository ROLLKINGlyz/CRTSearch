const { canAccess } = require('../../core/tier')
const { colorOf, nameOf } = require('../../config/lines')
const { getAsset } = require('../../core/remote-data')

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
      updatedAt: (this.raw && this.raw.updatedAt) || '',
      hasData: lines.length > 0,
    })
  },

  refresh() {
    const lines = (this.raw && this.raw.lines) || []
    const kw = String(this.data.keyword || '').trim()
    const active = this.data.activeLine || 'all'

    const list = []
    let stopCount = 0
    const routeSet = new Set()

    lines.forEach((line) => {
      if (active !== 'all' && line.id !== active) return

      ;(line.stations || []).forEach((st) => {
        const stops = st.stops || []
        const stationHit = !kw || st.name.indexOf(kw) >= 0
        const routeHits = kw
          ? stops.filter((s) => (s.routes || []).some((r) => r.indexOf(kw) >= 0))
          : []

        if (!stationHit && !routeHits.length) return

        // 搜站点名时展示该站全部公交站；搜线路号时只展示命中该线路的公交站
        const showStops = stationHit ? stops : routeHits
        const routesOfStop = (s) => (s.routes && s.routes.length) || 0

        const mapped = showStops.map((s, i) => ({
          stop: s.stop,
          routes: s.routes || [],
          remark: s.remark || '',
          _key: `${line.id}-${st.name}-${i}`,
        }))

        stopCount += mapped.length
        mapped.forEach((s) => s.routes.forEach((r) => routeSet.add(r)))

        list.push({
          lineId: line.id,
          lineName: nameOf(line.id, line.name),
          color: colorOf(line.id, line.color),
          station: st.name,
          stops: mapped,
          stopTotal: mapped.length,
          routeTotal: mapped.reduce((n, s) => n + s.routes.length, 0),
          routeOnly: !stationHit && routeHits.length > 0,
        })
      })
    })

    this.setData({ list, stationCount: list.length, stopCount, routeCount: routeSet.size })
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
