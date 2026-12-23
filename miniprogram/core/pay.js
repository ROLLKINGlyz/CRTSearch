// 官方支付：个人主体虚拟支付（道具直购 wx.requestVirtualPayment）
// 流程：wx.login 取 code → xpayOrder 生成签名与订单 → 拉起支付 → xpayQuery 兜底查单 → 同步档位
const { PLANS, applyRedeem } = require('../config/tiers')

const PAY_MODE = 'cloud'
const CLOUD_ENV = 'cloud1-d5g4bw0bc399e486c'

function wxLoginCode() {
  return new Promise((resolve, reject) => {
    wx.login({
      success: (res) => (res && res.code ? resolve(res.code) : reject(new Error('登录失败'))),
      fail: reject,
    })
  })
}

function checkIosVersion() {
  try {
    const sys = wx.getSystemInfoSync ? wx.getSystemInfoSync() : {}
    if (sys.platform !== 'ios') return true
    const cur = String(sys.version || '').split('.').map(Number)
    const base = [8, 0, 68]
    for (let i = 0; i < 3; i++) {
      if ((cur[i] || 0) > base[i]) return true
      if ((cur[i] || 0) < base[i]) break
    }
    wx.showModal({
      title: '提示',
      content: '请将微信更新至 8.0.68 及以上版本后再进行支付',
      showCancel: false,
    })
    return false
  } catch (e) {
    return true
  }
}

async function requestPay(planId, mode) {
  if (PAY_MODE === 'mock') return mockPay(planId, mode)
  return cloudPay(planId, mode)
}

// 本地模拟：按与兑换码相同的规则写入本地订阅
function mockPay(planId, mode) {
  const plan = PLANS[planId]
  if (!plan) return Promise.resolve({ ok: false, reason: '套餐不存在' })
  return new Promise((resolve) => {
    wx.showLoading({ title: '模拟支付中', mask: true })
    setTimeout(() => {
      wx.hideLoading()
      const tier = require('./tier')
      const current = tier.getLocalSubscription()
      const next = applyRedeem(current, plan, mode || 'now')
      if (next.blocked) {
        return resolve({ ok: false, reason: '当前档位更高，无法购买更低档位' })
      }
      if (next.needChoice) {
        return resolve({ ok: false, reason: '需要选择生效方式' })
      }
      tier.setLocalSubscription(next)
      resolve({ ok: true, mock: true, planId, tier: next.tier, expireAt: next.expireAt })
    }, 800)
  })
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms))
}

async function cloudPay(planId, mode) {
  const plan = PLANS[planId]
  if (!plan) return { ok: false, reason: '套餐不存在' }
  if (!checkIosVersion()) return { ok: false, reason: '微信版本过低' }

  try {
    const code = await wxLoginCode()
    let platform = ''
    try {
      const sys = wx.getSystemInfoSync ? wx.getSystemInfoSync() : {}
      platform = String(sys.platform || '').toLowerCase() === 'ios' ? 'ios' : 'android'
    } catch (e) {}
    const orderRes = await wx.cloud.callFunction({
      name: 'xpayOrder',
      data: { planId, mode: mode || '', code, platform },
    })
    const r = orderRes.result || {}
    if (r.needChoice) {
      return { ok: false, needChoice: true, info: r }
    }
    if (r.errCode !== 0) {
      return { ok: false, reason: r.errMsg || '下单失败' }
    }
    const payData = r.payData || {}

    await new Promise((resolve, reject) => {
      wx.requestVirtualPayment({
        signData: payData.signData,
        paySig: payData.paySig,
        signature: payData.signature,
        mode: payData.mode || 'short_series_goods',
        success: resolve,
        fail: reject,
      })
    })

    // 发货以推送为主，这里用 query_order 兜底确认（最多 5 次）
    for (let i = 0; i < 5; i++) {
      try {
        const q = await wx.cloud.callFunction({ name: 'xpayQuery', data: { orderNo: r.orderNo } })
        const qr = (q && q.result) || {}
        if (qr.paid) break
      } catch (e) {}
      await sleep(800)
    }

    const server = await fetchServerSubscription()
    if (server) {
      require('./tier').setLocalSubscription(server)
    }
    return {
      ok: true,
      orderNo: r.orderNo,
      planId,
      pending: !server,
    }
  } catch (e) {
    const reason =
      e && e.errMsg && e.errMsg.includes('cancel')
        ? '已取消支付'
        : (e && e.errMsg) || '支付异常'
    return { ok: false, reason }
  }
}

async function fetchServerSubscription() {
  if (PAY_MODE === 'mock') return null
  try {
    const res = await wx.cloud.callFunction({ name: 'getUserTier' })
    const r = res && res.result
    if (!r || r.errCode !== 0) return null
    return {
      tier: Number(r.tier) || 0,
      expireAt: Number(r.expireAt) || 0,
      pendingTier: Number(r.pendingTier) || 0,
      pendingStartAt: Number(r.pendingStartAt) || 0,
      pendingDays: Number(r.pendingDays) || 0,
    }
  } catch (e) {
    console.warn('fetchServerSubscription failed', e)
    return null
  }
}

module.exports = { requestPay, fetchServerSubscription, PAY_MODE, CLOUD_ENV }
