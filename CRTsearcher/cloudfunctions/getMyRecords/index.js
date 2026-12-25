const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

const db = cloud.database()

const PLAN_NAMES = {
  pro_month: 'fans 月度',
  pro_quarter: 'fans 季度',
  pro_trial7: 'fans 7日体验',
  promax_month: 'fansplus 月度',
  promax_quarter: 'fansplus 季度',
  promax_year: 'fansplus 年度',
  promax_trial7: 'fansplus 7日体验',
  internal: '永久体验档',
}

function nameOf(planId) {
  return PLAN_NAMES[planId] || planId || '未知套餐'
}

function ts(v) {
  if (!v) return 0
  if (v instanceof Date) return v.getTime()
  const t = new Date(v).getTime()
  return isNaN(t) ? 0 : t
}

exports.main = async () => {
  const openid = cloud.getWXContext().OPENID
  if (!openid) return { errCode: 401, errMsg: '未获取到用户身份' }

  let redeems = []
  let orders = []

  // 兑换记录：redeem_codes 里 usedBy 为当前用户
  try {
    const res = await db.collection('redeem_codes')
      .where({ usedBy: openid, used: true })
      .orderBy('usedAt', 'desc')
      .limit(100)
      .get()
    redeems = (res.data || []).map((d) => ({
      planId: d.planId,
      planName: nameOf(d.planId),
      usedAt: ts(d.usedAt),
    }))
  } catch (e) {
    console.warn('[getMyRecords] 读兑换记录失败', e)
  }

  // 购买记录：pay_orders 里 _openid 为当前用户
  try {
    const res = await db.collection('pay_orders')
      .where({ _openid: openid })
      .orderBy('createdAt', 'desc')
      .limit(100)
      .get()
    orders = (res.data || []).map((d) => ({
      orderNo: d.orderNo || '',
      planId: d.planId,
      planName: nameOf(d.planId),
      fee: Number(d.totalFee) || 0,
      status: d.status || 'pending',
      mode: d.mode || 'now',
      createdAt: ts(d.createdAt),
      paidAt: ts(d.paidAt),
    }))
  } catch (e) {
    console.warn('[getMyRecords] 读购买记录失败', e)
  }

  return { errCode: 0, redeems, orders }
}
