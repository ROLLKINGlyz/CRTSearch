const { getAsset } = require('../../core/remote-data')
const { colorOf } = require('../../config/lines')
const { modelBadge, hasModel } = require('../../config/line-models')

const STATUS_COLOR = [
  ['土建进行中', '#ff9500'],
  ['围护结构', '#ff9500'],
  ['主体结构', '#ff9500'],
  ['盾构', '#ff6b00'],
  ['暗挖', '#ff6b00'],
  ['洞通', '#00a3e0'],
  ['主体封顶', '#00a3e0'],
  ['铺轨', '#8a75d1'],
  ['电通', '#00bcd4'],
  ['热滑', '#00bcd4'],
  ['换乘通道建设', '#00bcd4'],
  ['换乘通道完成', '#0a7f3f'],
  ['联调联试', '#0a7f3f'],
  ['站后装修', '#0a7f3f'],
  ['试运行', '#0a7a3f'],
  ['已运营', '#0a7f3f'],
]

function statusColor(status) {
  if (!status) return '#8a919f'
  for (const [key, color] of STATUS_COLOR) {
    if (status.includes(key)) return color
  }
  return '#8a919f'
}

// 剩余工程：换乘通道类工点，或状态里写明“换乘通道”的条目
function isExistingItem(it) {
  if (!it) return false
  if (it.type === 'channel') return true
  return !!(it.status && it.status.indexOf('换乘通道') >= 0)
}

function sumItems(groups) {
  return groups.reduce((n, g) => n + g.items.length, 0)
}

Page({
  data: {
    tab: 'stations',
    lines: [{ id: 'all', name: '全部线路', color: '#333' }],
    currentLineId: 'all',
    newGroups: [],
    existingGroups: [],
    overallGroups: [],
    newCount: 0,
    existingCount: 0,
    updatedAt: '',
  },

  onLoad() {
    this.bootstrap()
  },

  // 云端数据同步完成后回到本页也能刷新
  onShow() {
    this.bootstrap()
  },

  readData() {
    let stationsData = {}
    let overallData = {}
    try {
      stationsData = getAsset('construction') || {}
    } catch (e) {
      console.error('[construction] 读取在建站点数据失败', e)
    }
    try {
      overallData = getAsset('constructionOverall') || {}
    } catch (e) {
      console.error('[construction] 读取整体进度数据失败', e)
    }
    this.stationsData = stationsData
    this.overallData = overallData
  },

  bootstrap() {
    try {
      this.readData()
      this.buildLines()
      this.applyFilter()
    } catch (e) {
      console.error('[construction] 初始化失败', e)
      wx.showToast({ title: '数据加载失败', icon: 'none' })
    }
  },

  buildLines() {
    const map = new Map()
    const add = (l) => {
      if (!l || !l.id) return
      if (!map.has(l.id)) {
        map.set(l.id, {
          id: l.id,
          name: l.name || l.id,
          color: colorOf(l.id, l.color || '#666'),
        })
      }
    }

    const sLines = (this.stationsData && this.stationsData.lines) || []
    const oLines = (this.overallData && this.overallData.lines) || []

    sLines.forEach(add)
    oLines.forEach(add)

    this.setData({
      lines: [{ id: 'all', name: '全部线路', color: '#333' }, ...map.values()],
    })
  },

  switchTab(e) {
    const tab = e.currentTarget.dataset.tab
    if (tab !== 'stations' && tab !== 'overall') return
    this.setData({ tab })
    this.applyFilter()
  },

  selectLine(e) {
    const id = e.currentTarget.dataset.id
    this.setData({ currentLineId: id })
    this.applyFilter()
  },

  pickLines(src) {
    const list = (src && src.lines) || []
    const { currentLineId } = this.data
    return currentLineId === 'all' ? list : list.filter((l) => l.id === currentLineId)
  },

  applyFilter() {
    const { tab } = this.data

    if (tab === 'stations') {
      const { newGroups, existingGroups } = this.buildStationGroups(this.pickLines(this.stationsData))
      this.setData({
        newGroups,
        existingGroups,
        newCount: sumItems(newGroups),
        existingCount: sumItems(existingGroups),
        overallGroups: [],
        updatedAt: (this.stationsData && this.stationsData.updatedAt) || '',
      })
      return
    }

    const overallGroups = this.buildOverallGroups(this.pickLines(this.overallData))
    this.setData({
      newGroups: [],
      existingGroups: [],
      newCount: 0,
      existingCount: 0,
      overallGroups,
      updatedAt: (this.overallData && this.overallData.updatedAt) || '',
    })
  },

  // 新建线路 / 剩余工程 两类卡片
  buildStationGroups(list) {
    const news = []
    const existing = []

    list.forEach((l) => {
      const items = (l.items || []).map((it, idx) => ({
        ...it,
        _key: `${l.id}-${it.no || idx}-${it.type || 'x'}`,
        statusColor: statusColor(it.status),
      }))

      const base = {
        lineId: l.id,
        lineName: l.name || l.id,
        color: colorOf(l.id, l.color),
        model: modelBadge(l.id),
        modelPending: !hasModel(l.id),
      }

      const newItems = items.filter((it) => !isExistingItem(it))
      const oldItems = items.filter((it) => isExistingItem(it))

      if (newItems.length) news.push({ ...base, items: newItems })
      if (oldItems.length) existing.push({ ...base, items: oldItems })
    })

    return { newGroups: news, existingGroups: existing }
  },

  buildOverallGroups(list) {
    return list.map((l) => ({
      lineId: l.id,
      lineName: l.name || l.id,
      color: colorOf(l.id, l.color),
      model: modelBadge(l.id),
      modelPending: !hasModel(l.id),
      phases: (l.phases || []).map((p, idx) => ({
        ...p,
        _key: `${l.id}-${p.phase || ''}-${idx}`,
        statusColor: statusColor(p.status),
      })),
    }))
  },
})
