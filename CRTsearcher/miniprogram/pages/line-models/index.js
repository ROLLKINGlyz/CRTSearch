const { list } = require('../../config/lines')
const { getModel } = require('../../config/line-models')

const STATUS_ORDER = ['运营中', '在建', '规划中']

Page({
  data: {
    groups: [],
    total: 0,
  },

  onLoad() {
    this.render()
  },

  // 云数据更新后回到本页也能刷新
  onShow() {
    this.render()
  },

  render() {
    let groups = []
    let total = 0

    try {
      const lines = list()
      total = lines.length

      const buckets = {}
      STATUS_ORDER.forEach((s) => { buckets[s] = [] })

      lines.forEach((line) => {
        const m = getModel(line.id)
        const status = m.status && buckets[m.status] ? m.status : '规划中'
        buckets[status].push({
          id: line.id,
          name: line.name,
          color: line.color,
          pantone: line.pantone,
          model: m.model || '待定',
          pending: !m.model || m.model === '待定',
          formation: m.formation || '—',
          serviceType: m.serviceType || '',
          speed: m.speed ? m.speed + ' km/h' : '—',
          maker: m.maker || '',
          note: m.note || '',
        })
      })

      groups = STATUS_ORDER
        .filter((s) => buckets[s].length)
        .map((s) => ({ status: s, rows: buckets[s] }))
    } catch (e) {
      console.error('[line-models] 数据渲染失败', e)
    }

    this.setData({ groups, total })
  },
})
