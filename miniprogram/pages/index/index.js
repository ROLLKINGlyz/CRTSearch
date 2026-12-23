const { MODULES } = require('../../config/modules')
const {
  getEffectiveTier,
  canAccess,
  formatExpireAt,
  getLocalSubscription,
} = require('../../core/tier')

function tierLabelOf(t) {
  return t === 0 ? '普通用户' : t === 1 ? 'fans' : 'fansplus'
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

  // 云端 notes 可能是数组也可能是字符串（后台填错/换行），统一成数组
  normNotes(v) {
    if (Array.isArray(v)) {
      return v.map((x) => String(x || '').trim()).filter((x) => x)
    }
    if (typeof v === 'string') {
      const s = v.trim()
      if (s.startsWith('[')) {
        try {
          const arr = JSON.parse(s)
          if (Array.isArray(arr)) {
            return arr.map((x) => String(x || '').trim()).filter((x) => x)
          }
        } catch (e) {}
      }
      return s
        .split(/\r?\n|[;；]/)
        .map((x) => x.trim())
        .filter((x) => x)
    }
    return []
  },

  // 新版本已下载完成 → 弹窗提示重启
  async checkUpdate() {
    try {
      const app = getApp()
      if (!app || !app.globalData || !app.globalData.pendingUpdate) return
      const info = require('../../config/changelog')
      const remoteData = require('../../core/remote-data')
      const appVersion = require('../../core/app-version')

      // 1) 先拿本地 manifest；没有版本/说明时再直接调云端取一次
      let manifest = null
      try {
        manifest = remoteData.getManifest()
      } catch (e) {}
      const hasNotes = manifest && this.normNotes(manifest.notes).length > 0
      if (!manifest || !hasNotes || !manifest.appVersion) {
        try {
          const res = await wx.cloud.callFunction({
            name: 'getRemoteData',
            data: { key: '__manifest__' },
          })
          const r = (res && res.result) || {}
          if (r.errCode === 0) manifest = r
        } catch (e) {
          console.warn('[index] 拉取 manifest 失败', e)
        }
      }

      // 2) 版本号：上传版本 → 云端 appVersion → 本地 changelog
      const version =
        appVersion.getUploadVersion() ||
        (manifest && manifest.appVersion) ||
        info.version

      // 3) 更新说明优先用云端，云端没有才用本地
      let notes = this.normNotes(manifest && manifest.notes)
      if (!notes.length) notes = this.normNotes(info.notes)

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

  goOrders() {
    wx.navigateTo({ url: '/pages/orders/index' })
  },
})