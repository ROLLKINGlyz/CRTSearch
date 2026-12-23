const { getAsset } = require('../../core/remote-data')
const { colorOf } = require('../../config/lines')
const { modelBadge, hasModel } = require('../../config/line-models')

// #RRGGBB → rgba(r,g,b,a)
function rgba(hex, alpha) {
  const h = String(hex || '#999999').replace('#', '')
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h
  const r = parseInt(full.slice(0, 2), 16) || 0
  const g = parseInt(full.slice(2, 4), 16) || 0
  const b = parseInt(full.slice(4, 6), 16) || 0
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

Page({
  data: {
    // 概率前面的可变前缀（如「第五期建设」「第六期建设」）
    probPrefix: '第五期建设',
    lineName: '',
    color: '#333',
    model: '',
    modelChipStyle: '',
    modelPending: true,
    groups: [],
  },

  onLoad(options) {
    this.lineId = options && options.id
    this.render()
  },

  onShow() {
    if (this.lineId) this.render()
  },

  render() {
    let plans = { lines: [] }
    try {
      plans = getAsset('futurePlans') || { lines: [] }
    } catch (e) {
      console.error('[future-plan/detail] 读取远期规划数据失败', e)
    }

    const id = this.lineId
    const line = (plans.lines || []).find((l) => l.id === id)
    if (!line) return

    const color = colorOf(line.id, line.color)
    const items = line.items || []

    // 按「区间 → 其下站点」分组：遇到 section 就开一个新分组，后续站点挂到该分组
    const groups = []
    let cur = null
    items.forEach((it) => {
      if (it.type === 'section') {
        cur = { section: it, stations: [] }
        groups.push(cur)
      } else {
        if (!cur) {
          cur = { section: null, stations: [] }
          groups.push(cur)
        }
        cur.stations.push(it)
      }
    })

    wx.setNavigationBarTitle({ title: `${line.name} 规划详情` })
    this.setData({
      lineName: line.name,
      color,
      model: modelBadge(line.id),
      modelChipStyle: `background:${rgba(color, 0.12)};color:${color};border:1px solid ${rgba(color, 0.28)};`,
      modelPending: !hasModel(line.id),
      groups,
    })
  },
})
