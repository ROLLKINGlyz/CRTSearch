const { getAsset } = require('../../core/remote-data')
const { colorOf, nameOf, list } = require('../../config/lines')
const { modelBadge, hasModel } = require('../../config/line-models')

// 从「1号线一期（较场口至沙坪坝）」里拆出期次和范围
function splitPhase(section, rawName) {
  let s = String(section || '').trim()
  const prefix = rawName ? String(rawName) : ''
  if (prefix && s.indexOf(prefix) === 0) {
    s = s.slice(prefix.length).trim()
  }
  const m = s.match(/^(.*?)（(.+)）$/)
  if (m) {
    return { phase: (m[1] || '').trim() || '全线', scope: m[2].trim() }
  }
  return { phase: s || '全线', scope: '' }
}

Page({
  data: {
    tabs: [{ id: 'all', name: '全部线路', color: '#333' }],
    activeTab: 'all',
    keyword: '',
    groups: [],
    lineCount: 0,
    segCount: 0,
  },

  onLoad() {
    this.load()
  },

  // 云端数据同步完成后回到本页也能刷新
  onShow() {
    this.load()
  },

  load() {
    let data = { lines: [] }
    try {
      data = getAsset('history') || { lines: [] }
    } catch (e) {
      console.error('[history] 读取历史工期数据失败', e)
    }

    const orderMap = {}
    list().forEach((l, i) => { orderMap[l.id] = i })

    // 去掉数据里那条重复的「总体区间」聚合记录，只保留真实线路
    const lines = (data.lines || [])
      .filter((l) => l && l.id && l.id !== 'all')
      .sort((a, b) => {
        const oa = orderMap[a.id] === undefined ? 999 : orderMap[a.id]
        const ob = orderMap[b.id] === undefined ? 999 : orderMap[b.id]
        return oa - ob
      })

    this.historyLines = lines

    this.setData({
      tabs: [{ id: 'all', name: '全部线路', color: '#333' }].concat(
        lines.map((l) => ({
          id: l.id,
          name: nameOf(l.id, l.name),
          color: colorOf(l.id, l.color),
        }))
      ),
    })

    this.render(this.data.activeTab)
  },

  switchTab(e) {
    const id = e.currentTarget.dataset.id
    this.setData({ activeTab: id })
    this.render(id)
  },

  onKeywordInput(e) {
    this.setData({ keyword: e.detail.value })
    this.render(this.data.activeTab)
  },

  clearKeyword() {
    this.setData({ keyword: '' })
    this.render(this.data.activeTab)
  },

  render(id) {
    const all = this.historyLines || []
    const picked = id === 'all' ? all : all.filter((l) => l.id === id)
    const kw = String(this.data.keyword || '').trim()
    // 总览页只显示期次分组；点进单条线路或搜索时才展开「站点」明细
    const withStations = id !== 'all' || !!kw

    const groups = picked.map((line) => {
      const items = (line.items || []).filter((it) => {
        if (!kw) return true
        const hay = [it.section, it.station, it.name, it.remark].filter(Boolean).join(' ')
        return hay.indexOf(kw) >= 0
      })
      const phaseOrder = []
      const phaseMap = {}
      const stations = []

      items.forEach((it, idx) => {
        const key = `${line.id}-${idx}`

        // 没有 section 的是单站记录，单独归到「站点」组
        if (!it.section) {
          if (withStations) {
            stations.push({
              ...it,
              _key: key,
              title: it.station || it.name || '',
            })
          }
          return
        }

        const parsed = splitPhase(it.section, line.name)
        if (!phaseMap[parsed.phase]) {
          phaseMap[parsed.phase] = { phase: parsed.phase, items: [] }
          phaseOrder.push(parsed.phase)
        }
        phaseMap[parsed.phase].items.push({
          ...it,
          _key: key,
          title: parsed.scope || it.section,
        })
      })

      const phases = phaseOrder.map((p) => phaseMap[p])
      if (stations.length) phases.push({ phase: '站点', items: stations })

      return {
        lineId: line.id,
        lineName: nameOf(line.id, line.name),
        color: colorOf(line.id, line.color),
        model: modelBadge(line.id),
        modelPending: !hasModel(line.id),
        count: withStations ? items.length : items.length - (items.filter((i) => !i.section).length),
        phases,
      }
    })

    const visible = groups.filter((g) => g.phases.some((ph) => ph.items.length > 0))

    this.setData({
      groups: visible,
      lineCount: visible.length,
      segCount: visible.reduce((n, g) => n + g.count, 0),
    })
  },
})
