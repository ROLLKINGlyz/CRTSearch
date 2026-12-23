// 查询用户当前档位（含「到期后排队生效」的档位）
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

const DAY = 86400000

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

exports.main = async () => {
  const openid = cloud.getWXContext().OPENID
  const db = cloud.database()
  const res = await db.collection('user_tiers').where({ _openid: openid }).get()
  const doc = res.data[0]
  if (!doc) return { errCode: 0, tier: 0, expireAt: 0 }

  const eff = effectiveSub(doc, Date.now())
  return {
    errCode: 0,
    tier: eff.tier,
    expireAt: eff.expireAt,
    pendingTier: Number(doc.pendingTier) || 0,
    pendingStartAt: Number(doc.pendingStartAt) || 0,
    pendingDays: Number(doc.pendingDays) || 0,
  }
}
