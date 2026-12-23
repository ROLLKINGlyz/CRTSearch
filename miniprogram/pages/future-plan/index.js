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

function hit(kw, fields) {
  const hay = fields.filter(Boolean).join(' ')
  return hay.indexOf(kw) >= 0
}

Page({
  data: {
    // ★ 统一在这里修改前缀，比如改为 '第六期建设' 或 '已批复'
    probPrefix: '第五期建设',
    keyword: '',
    tabs: [{ id: 'all', name: '全部线路' }],
    activeTab: 'all',
    displayLines: [],
  },

  onLoad() {
    this.loadData()
    this.setData({ activeTab: 'all' })
    this.render('all')
  },

  onShow() {
    this.loadData()
    this.render(this.data.activeTab)
  },

  loadData() {
    try {
      this.plans = getAsset('futurePlans') || { lines: [] }
    } catch (e) {
      console.error('[future-plan] 读取远期规划数据失败', e)
      this.plans = { lines: [] }
    }

    const lines = (this.plans && this.plans.lines) || []
    const tabs = [{ id: 'all', name: '全部线路' }].concat(
      lines.map((l) => ({ id: l.id, name: l.name }))
    )
    this.setData({ tabs })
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

  // 区间筛选：区间本身命中，或它下面的站点命中，都算命中
  filterSections(items, kw) {
    if (!kw) return items.filter((it) => it.type === 'section')

    const sections = []
    let cur = null
    items.forEach((it) => {
      if (it.type === 'section') {
        cur = { section: it, matched: hit(kw, [it.range, it.timeline, it.source, it.remark]) }
        sections.push(cur)
        return
      }
      if (!cur) {
        cur = { section: null, matched: false }
        sections.push(cur)
      }
      if (hit(kw, [it.range, it.timeline, it.source, it.remark])) cur.matched = true
    })

    return sections.filter((g) => g.matched && g.section).map((g) => g.section)
  },

  render(id) {
    const lines = (this.plans && this.plans.lines) || []
    const kw = String(this.data.keyword || '').trim()
    let linesToShow = []

    if (id === 'all') {
      linesToShow = lines.filter((line) => line.items && line.items.length > 0)
    } else {
      const line = lines.find((l) => l.id === id)
      if (line && line.items && line.items.length > 0) {
        linesToShow = [line]
      }
    }

    const processedLines = linesToShow
      .map((line) => {
        const color = colorOf(line.id, line.color)
        const sections = this.filterSections(line.items || [], kw)
        return {
          ...line,
          color,
          model: modelBadge(line.id),
          modelPending: !hasModel(line.id),
          modelChipStyle: `background:${rgba(color, 0.12)};color:${color};border:1px solid ${rgba(color, 0.28)};`,
          sections,
        }
      })
      .filter((line) => !kw || line.sections.length > 0)

    this.setData({ displayLines: processedLines })
  },

  goDetail(e) {
    const id = e.currentTarget.dataset.id
    wx.navigateTo({
      url: `/pages/future-plan/detail?id=${id}`,
    })
  },
})
