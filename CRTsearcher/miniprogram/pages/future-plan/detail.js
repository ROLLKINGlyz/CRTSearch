const { getAsset } = require('../../core/remote-data')
const { colorOf } = require('../../config/lines')
const { modelBadge, hasModel } = require('../../config/line-models')

Page({
  data: {
    // ★ 同步修改这里
    probPrefix: '第五期建设',
    lineName: '',
    color: '#333',
    model: '',
    modelPending: true,
    items: [],
  },

  onLoad(options) {
    this.lineId = options && options.id
    this.render()
  },

  onShow() {
    // 云端数据更新后回到本页也能刷新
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

    wx.setNavigationBarTitle({ title: `${line.name} 规划详情` })
    this.setData({
      lineName: line.name,
      color: colorOf(line.id, line.color),
      model: modelBadge(line.id),
      modelPending: !hasModel(line.id),
      items: line.items || [],
    })
  },
})
