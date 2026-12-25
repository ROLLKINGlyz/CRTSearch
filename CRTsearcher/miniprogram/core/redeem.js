// 兑换码核销
// 规则：
//   · 当前高档仍在有效期 → 低档码不能兑换，提示等过期后再来
//   · 同档 → 累加时长
//   · 升档 → 先返回 needChoice，由页面询问「立刻覆盖」还是「到期后开始」
const { PLANS, applyRedeem } = require('../config/tiers')
const tier = require('./tier')
const pay = require('./pay')

// 开发模式下的测试码（PAY_MODE = 'mock' 时生效）
const DEMO_CODES = {
  'DEMO-PROMAX-M': 'promax_month',
  'DEMO-PRO-Q': 'pro_quarter',
  'DEMO-PROMAX-Q': 'promax_quarter',
  'DEMO-PROMAX-Y': 'promax_year',
  'DEMO-VIP-PERM': 'internal',
}

const CODE_RE = /^[A-Z0-9][A-Z0-9-]{5,31}$/

function normalize(code) {
  return String(code || '').trim().toUpperCase()
}

function tierName(t) {
  return t === 0 ? '普通用户' : t === 1 ? 'fans' : 'fansplus'
}

function fmt(ts) {
  return tier.formatExpireAt(ts)
}

async function redeem(code, options) {
  const c = normalize(code)
  const mode = options && options.mode // 'now' | 'wait'
  if (!c) return { ok: false, reason: '请输入兑换码' }
  if (!CODE_RE.test(c)) return { ok: false, reason: '兑换码格式不正确' }

  if (pay.PAY_MODE === 'mock') {
    const planId = DEMO_CODES[c]
    if (!planId) return { ok: false, reason: '开发模式下仅支持内置测试码' }

    const plan = PLANS[planId]
    const r = applyRedeem(tier.getLocalSubscription(), plan, mode)

    if (r.blocked) {
      return {
        ok: false,
        reason: `当前 ${tierName(r.fromTier)} 有效期内无法兑换 ${tierName(r.toTier)}，请在 ${fmt(r.currentEnd)} 之后再兑换`,
      }
    }
    if (r.needChoice) {
      return {
        ok: false,
        needChoice: true,
        fromTier: r.fromTier,
        toTier: r.toTier,
        currentEnd: r.currentEnd,
        planName: plan.name,
      }
    }

    tier.setLocalSubscription(r)
    return {
      ok: true,
      tier: tier.getEffectiveTier(),
      expireAt: tier.getEffectiveEnd(),
      planId,
      planName: plan.name,
      permanent: !!plan.permanent,
      waiting: !!r.pendingTier,
    }
  }

  try {
    const res = await wx.cloud.callFunction({
      name: 'redeemCode',
      data: { code: c, mode: mode || '' },
    })
    const r = (res && res.result) || {}

    if (r.needChoice) {
      return {
        ok: false,
        needChoice: true,
        fromTier: r.fromTier,
        toTier: r.toTier,
        currentEnd: r.currentEnd,
        planName: r.planName,
      }
    }

    if (r.errCode !== 0) return { ok: false, reason: r.errMsg || '兑换失败' }

    tier.setLocalSubscription({
      tier: r.tier,
      expireAt: r.expireAt,
      pendingTier: r.pendingTier,
      pendingStartAt: r.pendingStartAt,
      pendingDays: r.pendingDays,
    })
    return {
      ok: true,
      tier: r.tier,
      expireAt: r.expireAt,
      planId: r.planId,
      planName: r.planName,
      permanent: !!r.permanent,
      waiting: !!r.waiting,
    }
  } catch (e) {
    console.error('[redeem] 调用失败', e)
    return { ok: false, reason: '网络异常，请稍后重试' }
  }
}

module.exports = { redeem, normalize, DEMO_CODES, CODE_RE, tierName }
