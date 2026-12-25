const remoteData = require('../../core/remote-data')

const KEY_NAMES = {
  network: '线网图',
  history: '历史开通',
  construction: '建设动态',
  constructionOverall: '建设周期',
  futurePlans: '远期线路',
  busTransfer: '公交换乘',
}

function fmtTime(ts) {
  if (!ts) return '从未同步'
  const d = new Date(ts)
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

Page({
  data: {
    nickname: '渝州地下铁',
    desc: '一个由红薯@藏在银河里的喵喵与@CR-Lyc维护的查询工具，可查询重庆轨道交通在建、远期与票价信息。',
    // ★ 配置两张二维码的路径和对应说明
    qrcodes: [
      { url: '/assets/group-qrcode.png', label: 'CR-Lyc公众号' },
      { url: '/assets/author-qrcode.png', label: '喵喵联系方式' },
    ],
    appVersion: '',
    sync: {
      remoteVersion: '—',
      localVersion: '—',
      lastSync: '从未同步',
      items: [],
      busy: false,
    },
  },

  // 当前运行的小程序版本（正式版 / 体验版 / 开发版），用来判断别的设备是不是旧包
  refreshVersion() {
    let text = ''
    try {
      const info = wx.getAccountInfoSync && wx.getAccountInfoSync()
      const mp = (info && info.miniProgram) || {}
      const env = mp.envVersion === 'release' ? '正式版' : mp.envVersion === 'trial' ? '体验版' : '开发版'
      const ver = require('../../core/app-version').getVersion()
      text = (ver || '未知版本') + ' · ' + env
    } catch (e) {
      text = ''
    }
    if (text) this.setData({ appVersion: text })
  },

  onShow() {
    this.refreshVersion()
    this.refreshSync()
  },

  // 数据同步状态：方便在别的设备上排查「为什么没更新」
  refreshSync() {
    let manifest = null
    let lastSync = 0
    try {
      manifest = wx.getStorageSync('remote_manifest') || null
      lastSync = wx.getStorageSync('remote_last_sync') || 0
    } catch (e) {}

    let keys = (remoteData && remoteData.KEYS) || []
    if (!keys.length) keys = Object.keys(KEY_NAMES)

    const items = keys.map((key) => {
      let has = false
      let size = 0
      try {
        const cached = wx.getStorageSync('remote_asset_' + key)
        if (cached) {
          has = true
          size = String(cached).length
        }
      } catch (e) {}
      return {
        key,
        name: KEY_NAMES[key] || key,
        has,
        sizeText: has ? Math.round(size / 1024) + ' KB' : '未缓存',
      }
    })

    this.setData({
    sync: {
        remoteVersion: (manifest && manifest.version) || '—',
        localVersion: (manifest && manifest.version) || '未同步',
        lastSync: fmtTime(lastSync),
        items,
        busy: false,
      },
    })
  },

  async doSync() {
    if (this.data.sync.busy) return
    this.setData({ 'sync.busy': true })
    wx.showLoading({ title: '同步中', mask: true })
    let updated = false
    try {
      updated = await remoteData.syncAll(true)
    } catch (e) {
      console.error('[about] 强制同步失败', e)
    }
    wx.hideLoading()
    this.refreshSync()
    wx.showToast({
      title: updated ? '已更新，退出页面可看到新数据' : '已是最新或同步失败',
      icon: 'none',
    })
  },

  // ★ 支持点击任意一张放大查看
  previewQrcode(e) {
    const index = e.currentTarget.dataset.index
    const urls = this.data.qrcodes.map(item => item.url)
    wx.previewImage({
      urls: urls,
      current: urls[index]
    })
  },
})
