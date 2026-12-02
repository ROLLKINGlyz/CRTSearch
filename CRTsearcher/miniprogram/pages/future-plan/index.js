const { getAsset } = require('../../core/remote-data')
const { colorOf } = require('../../config/lines')
const { modelBadge, hasModel } = require('../../config/line-models')

Page({
  data: {
    // ★ 统一在这里修改前缀，比如改为 '第六期建设' 或 '已批复'
    probPrefix: '第五期建设',
    tabs: [{ id: 'all', name: '全部线路' }],
    activeTab: 'all',
    displayLines: [],
  },

  onLoad() {
    this.loadData()
    this.setData({ activeTab: 'all' })
    this.render('all')
  },

  // 云端数据同步完成后回到本页也能刷新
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

  render(id) {
    const lines = (this.plans && this.plans.lines) || []
    let linesToShow = []

    if (id === 'all') {
      linesToShow = lines.filter((line) => line.items && line.items.length > 0)
    } else {
      const line = lines.find((l) => l.id === id)
      if (line && line.items && line.items.length > 0) {
        linesToShow = [line]
      }
    }

    // ★ 过滤出区间数据，只展示区间总览；顺带补上统一色和车型
    const processedLines = linesToShow.map((line) => {
      const sections = (line.items || []).filter((item) => item.type === 'section')
      return {
        ...line,
        color: colorOf(line.id, line.color),
        model: modelBadge(line.id),
        modelPending: !hasModel(line.id),
        sections,
      }
    })

    this.setData({ displayLines: processedLines })
  },

  // ★ 跳转到具体站点详情
  goDetail(e) {
    const id = e.currentTarget.dataset.id
    wx.navigateTo({
      url: `/pages/future-plan/detail?id=${id}`,
    })
  },
})
