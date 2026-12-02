const { MODULES } = require('../../config/modules')
const {
  getEffectiveTier,
  canAccess,
  formatExpireAt,
  getLocalSubscription,
} = require('../../core/tier')

function tierLabelOf(t) {
  return t === 0 ? '普通用户' : t === 1 ? 'fans' : 'fans+'
}

Page({
  data: {
    modules: [],
    tierLabel: '普通用户',
    expireText: '',
  },

  async onShow() {
    // 等档位同步完成，最多等 3 秒，失败也继续渲染
    const ready = getApp().globalData.ready
    if (ready && typeof ready.then === 'function') {
      await Promise.race([
        ready,
        new Promise((r) => setTimeout(r, 3000)),
      ])
    }
    this.render()
  },

  render() {
    let tier = 0
    let expireText = ''
    try {
      tier = getEffectiveTier()
      const sub = getLocalSubscription()
      expireText = tier > 0 ? formatExpireAt(sub.expireAt) : ''
    } catch (e) {
      console.error('[index] tier error', e)
    }

    let modules = []
    try {
      modules = MODULES.map((m) => ({
        ...m,
        locked: !canAccess(m.id),
        tierName: tierLabelOf(m.tier),
      }))
    } catch (e) {
      console.error('[index] modules error', e)
    }

    this.setData({ tierLabel: tierLabelOf(tier), expireText, modules })
  },

  goModule(e) {
    const { page, locked, coming } = e.currentTarget.dataset
    if (coming) {
      wx.showToast({ title: '该功能即将开放', icon: 'none' })
      return
    }
    if (locked) {
      wx.navigateTo({ url: '/pages/recharge/index' })
      return
    }
    if (page) wx.navigateTo({ url: page })
  },

  goRecharge() {
    wx.navigateTo({ url: '/pages/recharge/index' })
  },

  goAbout() {
    wx.navigateTo({ url: '/pages/about/index' })
  },
})