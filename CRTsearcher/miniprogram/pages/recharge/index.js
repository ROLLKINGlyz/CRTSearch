const { MODULES } = require('../../config/modules')
const tier = require('../../core/tier')
const pay = require('../../core/pay')
const { redeem, DEMO_CODES } = require('../../core/redeem')

Page({
  data: {
    code: '',
    cards: [],
    currentTier: 0,
    tierLabel: '普通用户',
    expireText: '未兑换',
    pendingText: '',
    redeeming: false,
    payMode: pay.PAY_MODE,
    demoCodes: [],
  },

  onShow() {
    this.refresh()
  },

  refresh() {
    const sub = tier.getLocalSubscription()
    const effective = tier.getEffectiveTier()
    const end = tier.getEffectiveEnd()
    const pending = tier.getPending()

    const nameMap = {}
    MODULES.forEach((m) => { nameMap[m.id] = m.name })
    const freeIds = new Set(tier.getUnlockedIds(0))

    // 只展示高级功能的权益清单
    const cards = [
      { id: 'pro', name: 'fans 粉丝解锁', tier: 1 },
      { id: 'promax', name: 'fans+ 粉丝解锁', tier: 2 },
    ].map((c) => ({
      id: c.id,
      name: c.name,
      tier: c.tier,
      moduleNames: tier.getUnlockedIds(c.tier)
        .filter((id) => !freeIds.has(id))
        .map((id) => nameMap[id] || id),
    }))

    this.setData({
      cards,
      currentTier: effective,
      tierLabel: effective === 0 ? '普通用户' : effective === 1 ? 'fans' : 'fans+',
      expireText: end && effective > 0 ? tier.formatExpireAt(end) : '未解锁',
      pendingText: pending
        ? `${tier.formatExpireAt(pending.startAt)} 起自动生效 ${pending.tier === 1 ? 'fans' : 'fans+'}`
        : '',
      demoCodes: pay.PAY_MODE === 'mock' ? Object.keys(DEMO_CODES) : [],
    })
  },

  onInput(e) {
    this.setData({ code: e.detail.value })
  },

  pasteCode() {
    wx.getClipboardData({
      success: (res) => {
        const text = String(res.data || '').trim()
        if (text) this.setData({ code: text })
      },
      fail: () => {
        wx.showToast({ title: '没有读取剪贴板的权限，请手动输入', icon: 'none' })
      },
    })
  },

  // 升档时询问：立刻覆盖 vs 到期后开始
  askUpgradeMode(info) {
    return new Promise((resolve) => {
      const from = info.fromTier === 1 ? 'fans' : 'fans+'
      const to = info.toTier === 1 ? 'fans' : 'fans+'
      wx.showModal({
        title: '解锁方式',
        content: `当前 ${from} 有效期至 ${tier.formatExpireAt(info.currentEnd)}。\n\n「立刻覆盖」：从今天起算 ${to}，剩余 ${from} 时长作废。\n「等待」：保留 ${from} 至到期，之后自动开始 ${to}。`,
        confirmText: '立刻覆盖',
        cancelText: '等待',
        success: (res) => resolve(!!res.confirm),
        fail: () => resolve(false),
      })
    })
  },

  async submit() {
    if (this.data.redeeming) return

    const code = String(this.data.code || '').trim()
    if (!code) {
      wx.showToast({ title: '请输入兑换码', icon: 'none' })
      return
    }

    this.setData({ redeeming: true })
    try {
      let result = await redeem(code)

      // 需要用户选择解锁方式
      if (result && result.needChoice) {
        this.setData({ redeeming: false })
        const immediate = await this.askUpgradeMode(result)
        this.setData({ redeeming: true })
        result = await redeem(code, { mode: immediate ? 'now' : 'wait' })
      }

      if (!result || !result.ok) {
        wx.showToast({ title: (result && result.reason) || '兑换失败', icon: 'none' })
        return
      }

      this.setData({ code: '' })
      this.refresh()

      if (result.waiting) {
        const pending = tier.getPending()
        wx.showModal({
          title: '解锁成功',
          content: `已登记：${pending ? tier.formatExpireAt(pending.startAt) : ''} 起自动生效 ${pending ? (pending.tier === 1 ? 'fans' : 'fans+') : ''}，至 ${pending ? tier.formatExpireAt(pending.endAt) : ''}`,
          showCancel: false,
          confirmText: '好的',
        })
      } else {
        wx.showModal({
          title: '解锁成功',
          content: `已解锁 ${result.tier === 1 ? 'fans' : 'fans+'}，有效期至 ${tier.formatExpireAt(result.expireAt)}`,
          showCancel: false,
          confirmText: '好的',
        })
      }
    } finally {
      this.setData({ redeeming: false })
    }
  },
})
