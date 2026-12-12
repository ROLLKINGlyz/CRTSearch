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
    // 新版本提示
    showUpdate: false,
    updateVersion: '',
    updateNotes: [],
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
    this.checkUpdate()
  },

  // 新版本已下载完成 → 弹窗提示重启
  checkUpdate() {
    try {
      const app = getApp()
      if (!app || !app.globalData || !app.globalData.pendingUpdate) return
      const info = require('../../config/changelog')

      // 版本号：与「关于」页同一套来源（上传版本 → config/changelog）
      const version = require('../../core/app-version').getVersion() || info.version

      let manifest = null
      try {
        manifest = require('../../core/remote-data').getManifest()
      } catch (e) {}
      const notes =
        manifest && manifest.notes && manifest.notes.length
          ? manifest.notes
          : info.notes || []

      const skipped = wx.getStorageSync('skip_update_version') || ''
      if (skipped && skipped === version) return

      this.setData({
        showUpdate: true,
        updateVersion: version,
        updateNotes: notes,
      })
    } catch (e) {
      console.warn('[index] 检查更新失败', e)
    }
  },

  closeUpdate() {
    this.setData({ showUpdate: false })
    wx.setStorageSync('skip_update_version', this.data.updateVersion)
  },

  restartApp() {
    this.setData({ showUpdate: false })
    const app = getApp()
    if (app && typeof app.applyUpdate === 'function') app.applyUpdate()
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