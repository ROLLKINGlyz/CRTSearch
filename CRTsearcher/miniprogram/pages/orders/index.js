const tier = require('../../core/tier')

function pad(n) { return n < 10 ? '0' + n : '' + n }
function fmt(ts) {
  if (!ts) return '—'
  const d = new Date(ts)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function statusText(s) {
  if (s === 'paid') return '已支付'
  if (s === 'pending') return '待支付'
  return s || '未知'
}

Page({
  data: {
    loading: true,
    records: [],
    tierLabel: '普通用户',
    expireText: '未解锁',
  },

  onShow() {
    this.refreshTier()
    this.loadRecords()
  },

  onPullDownRefresh() {
    this.refreshTier()
    this.loadRecords().then(() => wx.stopPullDownRefresh())
  },

  refreshTier() {
    try {
      const t = tier.getEffectiveTier()
      const end = tier.getEffectiveEnd()
      this.setData({
        tierLabel: t === 0 ? '普通用户' : t === 1 ? 'fans' : 'fansplus',
        expireText: t > 0 && end ? tier.formatExpireAt(end) : '未解锁',
      })
    } catch (e) {}
  },

  async loadRecords() {
    this.setData({ loading: true })
    try {
      const res = await wx.cloud.callFunction({ name: 'getMyRecords' })
      const r = (res && res.result) || {}
      if (r.errCode !== 0) {
        wx.showToast({ title: r.errMsg || '加载失败', icon: 'none' })
        return
      }

      // 购买与兑换合并成一条订单信息流
      const buys = (r.orders || []).map((o) => ({
        kind: 'buy',
        key: 'b_' + (o.orderNo || Math.random()),
        planName: o.planName,
        feeText: (o.fee / 100).toFixed(2).replace(/\.00$/, '') + ' 元',
        statusText: statusText(o.status),
        orderNo: o.orderNo || '',
        time: o.paidAt || o.createdAt || 0,
        timeText: fmt(o.paidAt || o.createdAt),
      }))
      const redeems = (r.redeems || []).map((x) => ({
        kind: 'redeem',
        key: 'r_' + (x.usedAt || Math.random()),
        planName: x.planName,
        statusText: '已兑换',
        orderNo: '',
        time: x.usedAt || 0,
        timeText: fmt(x.usedAt),
      }))
      const records = buys.concat(redeems).sort((a, b) => (b.time || 0) - (a.time || 0))
      this.setData({ records })
    } catch (e) {
      console.error('[orders] load fail', e)
      wx.showToast({ title: '加载失败，请稍后重试', icon: 'none' })
    } finally {
      this.setData({ loading: false })
    }
  },
})
