const { list } = require('../../config/lines')
const { getModel } = require('../../config/line-models')
const { getAsset, getAssetMeta, formatDate } = require('../../core/remote-data')

const LOCAL_INFO = require('../../data/line-info')

const STATUS_ORDER = ['运营中', '在建', '规划中']

Page({
  data: {
    groups: [],
    total: 0,
    updatedAt: '',
  },

  onLoad() {
    this.render()
  },

  // 云数据更新后回到本页也能刷新
  onShow() {
    this.render()
  },

  // 线路信息：优先云端 lineInfo，其次包内 line-info.js
  readInfo() {
    let info = null
    try {
      info = getAsset('lineInfo')
    } catch (e) {
      console.warn('[line-models] 读取 lineInfo 失败', e)
    }
    if (!info || !info.lines || !info.lines.length) info = LOCAL_INFO
    return info || { lines: [] }
  },

  render() {
    let groups = []
    let total = 0

    try {
      const info = this.readInfo()
      const byId = {}
      ;(info.lines || []).forEach((l) => {
        byId[l.id] = l
      })

      const lines = list()
      total = lines.length

      const buckets = {}
      STATUS_ORDER.forEach((s) => {
        buckets[s] = []
      })

      lines.forEach((line) => {
        const i = byId[line.id] || {}
        const m = getModel(line.id)
        const status = (i.status && buckets[i.status] ? i.status : '规划中')
        buckets[status].push({
          id: line.id,
          name: line.name,
          color: i.color || line.color,
          pantone: i.pantone || line.pantone,
          colorName: i.colorName || '',
          pattern: i.pattern || '',
          culture: i.culture || '',
          signatureStations: i.signatureStations || [],
          openDate: i.openDate || '',
          model: i.model || m.model || '待定',
          pending: !(i.model || m.model) || (i.model || m.model) === '待定',
          formation: i.formation || m.formation || '—',
          speed: m.speed ? m.speed + ' km/h' : '—',
          serviceType: i.serviceType || m.serviceType || '',
          maker: m.maker || '',
          note: i.modelNote || m.note || '',
        })
      })

      groups = STATUS_ORDER
        .filter((s) => buckets[s].length)
        .map((s) => ({ status: s, rows: buckets[s] }))
    } catch (e) {
      console.error('[line-models] 渲染失败', e)
    }

    this.setData({
      groups,
      total,
      updatedAt: formatDate(getAssetMeta('lineInfo').updatedAt) || (this.readInfo() || {}).updatedAt || '',
    })
  },
})
