const { requireTier } = require('../../core/tier')

Page({
  data: {
    stations: [],
    sourceLabel: '示例数据（接口待接入）',
    updatedAt: '',
    loading: false,
  },
  onLoad() {
    if (!requireTier('flow')) return
    this.refresh()
  },
  async refresh() {
    this.setData({ loading: true })
    const stations = await this.fetchFlow()
    this.setData({
      stations,
      loading: false,
      updatedAt: this.formatNow(),
    })
  },
  async fetchFlow() {
    // 预留：正式接入时改为 wx.cloud.callFunction({ name: 'getStationFlow' })
    return [
      { name: '较场口', in: 1280, out: 1150 },
      { name: '牛角沱', in: 2140, out: 1890 },
      { name: '四公里', in: 960, out: 1020 },
      { name: '沙坪坝', in: 1760, out: 1810 },
      { name: '重庆北站南广场', in: 2320, out: 2050 },
    ]
  },
  formatNow() {
    const d = new Date()
    const p = (n) => String(n).padStart(2, '0')
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
  },
})