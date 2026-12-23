const { MODULES } = require('../../config/modules')
const { PLANS, publicPlans, applyRedeem } = require('../../config/tiers')
const tier = require('../../core/tier')
const pay = require('../../core/pay')
const { redeem, DEMO_CODES } = require('../../core/redeem')

Page({
  data: {
    code: '',
    tab: 'buy',
    plans: [],
    selectedId: '',
    currentTier: 0,
    tierLabel: '普通用户',
    expireText: '未兑换',
    pendingText: '',
    redeeming: false,
    buying: false,
    isIos: false,
    payMode: pay.PAY_MODE,
    demoCodes: [],
  },

  onShow() {
    let platform = ''
    try {
      const sys = wx.getSystemInfoSync ? wx.getSystemInfoSync() : {}
      platform = sys.platform || ''
    } catch (e) {}
    this.setData({ isIos: platform === 'ios' })
    this.refresh()
  },

  refresh() {
    const effective = tier.getEffectiveTier()
    const end = tier.getEffectiveEnd()
    const pending = tier.getPending()

    const nameMap = {}
    MODULES.forEach((m) => { nameMap[m.id] = m.name })
    const freeIds = new Set(tier.getUnlockedIds(0))
    const modulesOf = (t) =>
      tier.getUnlockedIds(t)
        .filter((id) => !freeIds.has(id))
        .map((id) => nameMap[id] || id)

    const plans = publicPlans()
      .filter((p) => p.price > 0)
      .sort((a, b) => a.tier - b.tier || a.days - b.days)
      .map((p) => {
        const price = this.data.isIos ? (p.priceIos || p.price) : p.price
        return {
        id: p.id,
        name: p.name,
        tier: p.tier,
        days: p.days,
        price,
        priceText: '¥' + price,
        unit: p.days >= 365 ? '/年' : p.days >= 90 ? '/季' : '/月',
        tag: p.tag || '',
        desc: p.desc || '',
        highlight: !!p.highlight,
        modules: modulesOf(p.tier),
        }
      })

    // 保留用户已选的套餐；没有则默认选第一个
    let selectedId = this.data.selectedId
    if (!plans.some((p) => p.id === selectedId)) {
      selectedId = plans.length ? plans[0].id : ''
    }

    this.setData({
      plans,
      selectedId,
      currentTier: effective,
      tierLabel: effective === 0 ? '普通用户' : effective === 1 ? 'fans' : 'fansplus',
      expireText: end && effective > 0 ? tier.formatExpireAt(end) : '未解锁',
      pendingText: pending
        ? `${tier.formatExpireAt(pending.startAt)} 起自动生效 ${pending.tier === 1 ? 'fans' : 'fansplus'}`
        : '',
      demoCodes: pay.PAY_MODE === 'mock' ? Object.keys(DEMO_CODES) : [],
    })
  },

  selectPlan(e) {
    const id = e.currentTarget.dataset.id
    if (id) this.setData({ selectedId: id })
  },

  switchTab(e) {
    const tab = e.currentTarget.dataset.tab
    if (tab) this.setData({ tab })
  },

  // 官方支付购买（购买已选套餐）
  async buy() {
    const planId = this.data.selectedId
    if (!planId || this.data.buying) return
    const plan = PLANS[planId]
    if (!plan) return

    // 与兑换码相同的档位规则：低价拦截 / 升档选择 / 永久不再买
    const sub = tier.getLocalSubscription()
    const now = Date.now()
    if (Number(sub.expireAt) > now + 50 * 365 * 86400000) {
      wx.showModal({ title: '提示', content: '已是永久权益，无需重复购买', showCancel: false, confirmText: '好的' })
      return
    }
    let mode = ''
    const pre = applyRedeem(sub, plan, '', now)
    if (pre.blocked) {
      const from = pre.fromTier === 2 ? 'fansplus' : 'fans'
      const to = pre.toTier === 2 ? 'fansplus' : 'fans'
      wx.showModal({
        title: '无法购买',
        content: `当前 ${from} 有效期内无法购买更低档位 ${to}，请在 ${tier.formatExpireAt(pre.currentEnd)} 之后购买`,
        showCancel: false,
        confirmText: '好的',
      })
      return
    }
    if (pre.needChoice) {
      const immediate = await this.askUpgradeMode(pre)
      mode = immediate ? 'now' : 'wait'
    }

    const beforeTier = tier.getEffectiveTier()
    const beforeEnd = tier.getEffectiveEnd()
    this.setData({ buying: true })
    try {
      let result = await pay.requestPay(planId, mode)
      // 云端档位与本地不一致时（比如换了设备），按云端提示再让用户选一次
      if (result && result.needChoice && result.info) {
        const info = result.info
        const immediate = await this.askUpgradeMode(info)
        result = await pay.requestPay(planId, immediate ? 'now' : 'wait')
      }
      if (!result || !result.ok) {
        wx.showToast({ title: (result && result.reason) || '支付失败', icon: 'none' })
        return
      }
      try {
        if (typeof tier.syncFromServer === 'function') await tier.syncFromServer()
      } catch (err) {}
      this.refresh()
      const end = tier.getEffectiveEnd()
      const afterTier = tier.getEffectiveTier()
      const pending = tier.getPending()
      if (pending) {
        wx.showModal({
          title: '支付成功',
          content: `已登记：${tier.formatExpireAt(pending.startAt)} 起自动生效 ${pending.tier === 1 ? 'fans' : 'fansplus'}，至 ${tier.formatExpireAt(pending.endAt)}`,
          showCancel: false,
          confirmText: '好的',
        })
      } else if (afterTier > beforeTier || end > beforeEnd) {
        wx.showModal({
          title: '支付成功',
          content: `已解锁 ${afterTier === 1 ? 'fans' : 'fansplus'}，有效期至 ${end ? tier.formatExpireAt(end) : '—'}`,
          showCancel: false,
          confirmText: '好的',
        })
      } else {
        wx.showModal({
          title: '支付成功',
          content: '权益发放处理中，请稍后重新进入本页查看',
          showCancel: false,
          confirmText: '好的',
        })
      }
    } catch (err) {
      console.error('[recharge] buy error', err)
      wx.showToast({ title: '支付失败，请稍后再试', icon: 'none' })
    } finally {
      this.setData({ buying: false })
    }
  },

  onInput(e) {
    this.setData({ code: e.detail.value })
  },

  goOrders() {
    wx.navigateTo({ url: '/pages/orders/index' })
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
      const from = info.fromTier === 1 ? 'fans' : 'fansplus'
      const to = info.toTier === 1 ? 'fans' : 'fansplus'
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
          content: `已登记：${pending ? tier.formatExpireAt(pending.startAt) : ''} 起自动生效 ${pending ? (pending.tier === 1 ? 'fans' : 'fansplus') : ''}，至 ${pending ? tier.formatExpireAt(pending.endAt) : ''}`,
          showCancel: false,
          confirmText: '好的',
        })
      } else {
        wx.showModal({
          title: '解锁成功',
          content: `已解锁 ${result.tier === 1 ? 'fans' : 'fansplus'}，有效期至 ${tier.formatExpireAt(result.expireAt)}`,
          showCancel: false,
          confirmText: '好的',
        })
      }
    } finally {
      this.setData({ redeeming: false })
    }
  },
})
