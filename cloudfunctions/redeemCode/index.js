// 兑换码核销（云端权威逻辑，与小程序端 config/tiers.js 保持一致）
// 规则：
//   · 当前高档仍在有效期 → 低档码拒绝
//   · 同档 → 累加时长（排队的开始时间同步顺延）
//   · 升档 → 未指定 mode 时返回 needChoice，让用户选择立刻覆盖 / 到期后开始
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

const db = cloud.database()

const DAY = 86400000
const PERMANENT_EXPIRE = 4102444800000

const PLANS = {
  promax_month: { tier: 2, days: 30, name: '月度 ProMax' },
  pro_month: { tier: 1, days: 30, name: '月度 fans' },
  pro_quarter: { tier: 1, days: 90, name: '季度 Pro' },
  promax_quarter: { tier: 2, days: 90, name: '季度 ProMax' },
  promax_year: { tier: 2, days: 365, name: '年度 ProMax' },
  pro_trial7: { tier: 1, days: 7, name: 'fans 7日体验' },
  promax_trial7: { tier: 2, days: 7, name: 'fansplus 7日体验' },
  internal: { tier: 2, days: 0, name: '永久体验 ProMax', permanent: true },
}

function effectiveSub(sub, now) {
  const s = sub || {}
  const tier = Number(s.tier) || 0
  const expireAt = Number(s.expireAt) || 0
  if (tier > 0 && expireAt > now) return { tier, expireAt }

  const pTier = Number(s.pendingTier) || 0
  const pStart = Number(s.pendingStartAt) || 0
  const pDays = Number(s.pendingDays) || 0
  if (pTier > 0 && pStart > 0 && now >= pStart) {
    const end = pStart + pDays * DAY
    if (now < end) return { tier: pTier, expireAt: end }
  }
  return { tier: 0, expireAt: 0 }
}

function applyRedeem(sub, plan, mode, now) {
  const s = sub || {}
  const cur = effectiveSub(s, now)

  if (plan.permanent) {
    return {
      tier: Math.max(cur.tier, plan.tier),
      expireAt: PERMANENT_EXPIRE,
      pendingTier: 0,
      pendingStartAt: 0,
      pendingDays: 0,
    }
  }

  if (plan.tier < cur.tier) {
    return { blocked: true, fromTier: cur.tier, toTier: plan.tier, currentEnd: cur.expireAt }
  }

  if (plan.tier === cur.tier) {
    const base = cur.expireAt > now ? cur.expireAt : now
    const pStart = Number(s.pendingStartAt) || 0
    return {
      tier: plan.tier,
      expireAt: base + plan.days * DAY,
      pendingTier: Number(s.pendingTier) || 0,
      pendingStartAt: pStart > 0 ? pStart + plan.days * DAY : 0,
      pendingDays: Number(s.pendingDays) || 0,
    }
  }

  if (cur.tier === 0) {
    return {
      tier: plan.tier,
      expireAt: now + plan.days * DAY,
      pendingTier: 0,
      pendingStartAt: 0,
      pendingDays: 0,
    }
  }

  if (!mode) {
    return { needChoice: true, fromTier: cur.tier, toTier: plan.tier, currentEnd: cur.expireAt }
  }

  if (mode === 'now') {
    return {
      tier: plan.tier,
      expireAt: now + plan.days * DAY,
      pendingTier: 0,
      pendingStartAt: 0,
      pendingDays: 0,
    }
  }

  return {
    tier: cur.tier,
    expireAt: cur.expireAt,
    pendingTier: plan.tier,
    pendingDays: plan.days,
    pendingStartAt: cur.expireAt,
  }
}

exports.main = async (event = {}) => {
  const code = String(event.code || '').trim().toUpperCase()
  const mode = String(event.mode || '')
  const openid = cloud.getWXContext().OPENID
  if (!code) return { errCode: 400, errMsg: '请输入兑换码' }

  // 1. 查兑换码
  let snap
  try {
    snap = await db.collection('redeem_codes').where({ code }).limit(1).get()
  } catch (e) {
    console.error('[redeemCode] 查询失败', e)
    return { errCode: 500, errMsg: '服务异常，请稍后再试' }
  }

  const doc = snap.data && snap.data[0]
  if (!doc) return { errCode: 404, errMsg: '兑换码无效' }
  if (doc.used) return { errCode: 409, errMsg: '该兑换码已被使用' }

  const plan = PLANS[doc.planId]
  if (!plan) return { errCode: 400, errMsg: '兑换码对应的档位不存在' }

  // 2. 读用户当前档位
  let cur
  try {
    cur = await db.collection('user_tiers').where({ _openid: openid }).limit(1).get()
  } catch (e) {
    console.error('[redeemCode] 读用户档位失败', e)
    return { errCode: 500, errMsg: '服务异常，请稍后再试' }
  }
  const old = (cur.data && cur.data[0]) || null
  const now = Date.now()

  const next = applyRedeem(old, plan, mode, now)

  if (next.blocked) {
    const fmt = (ts) => new Date(ts).toISOString().slice(0, 10)
    return {
      errCode: 409,
      errMsg: `当前 ${next.fromTier === 2 ? 'ProMax' : 'Pro'} 有效期内无法兑换更低档位，请在 ${fmt(next.currentEnd)} 之后再兑换`,
    }
  }

  // 需要用户选择：此时不核销兑换码
  if (next.needChoice) {
    return {
      errCode: 0,
      needChoice: true,
      fromTier: next.fromTier,
      toTier: next.toTier,
      currentEnd: next.currentEnd,
      planName: plan.name,
    }
  }

  // 3. 原子核销
  let mark
  try {
    mark = await db.collection('redeem_codes')
      .where({ _id: doc._id, used: false })
      .update({ data: { used: true, usedBy: openid, usedAt: db.serverDate() } })
  } catch (e) {
    console.error('[redeemCode] 标记失败', e)
    return { errCode: 500, errMsg: '服务异常，请稍后再试' }
  }
  if (!mark.stats || !mark.stats.updated) return { errCode: 409, errMsg: '该兑换码已被使用' }

  // 4. 写回档位
  const payload = {
    tier: next.tier,
    expireAt: next.expireAt,
    pendingTier: next.pendingTier || 0,
    pendingStartAt: next.pendingStartAt || 0,
    pendingDays: next.pendingDays || 0,
    updatedAt: db.serverDate(),
  }

  try {
    if (old) {
      await db.collection('user_tiers').doc(old._id).update({ data: payload })
    } else {
      await db.collection('user_tiers').add({
        data: { _openid: openid, createdAt: db.serverDate(), ...payload },
      })
    }
  } catch (e) {
    console.error('[redeemCode] 写档位失败', e)
    return { errCode: 500, errMsg: '兑换码已核销但档位写入失败，请联系作者' }
  }

  return {
    errCode: 0,
    planId: doc.planId,
    planName: plan.name,
    tier: payload.tier,
    expireAt: payload.expireAt,
    pendingTier: payload.pendingTier,
    pendingStartAt: payload.pendingStartAt,
    pendingDays: payload.pendingDays,
    waiting: !!payload.pendingTier,
    permanent: !!plan.permanent,
  }
}
