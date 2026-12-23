const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

const U = require('./util')

async function handle(event = {}) {
  const db = cloud.database()
  const planId = String(event.planId || '')
  const mode = String(event.mode || '')
  const code = String(event.code || '')
  const platform = String(event.platform || '').toLowerCase() === 'ios' ? 'ios' : 'android'
  const plan = U.PURCHASABLE[planId]
  if (!plan) return { errCode: 400, errMsg: '套餐不存在或不可购买' }
  if (!U.offerId()) return { errCode: 500, errMsg: '未配置 XPAY_OFFER_ID' }
  if (!U.appKey()) return { errCode: 500, errMsg: '未配置 XPAY_APPKEY' }
  if (!U.appId() || !U.appSecret()) return { errCode: 500, errMsg: '未配置 WX_APPID / WX_APPSECRET' }

  const openidFromCloud = cloud.getWXContext().OPENID
  const now = Date.now()

  // 与兑换码同一套规则
  const curRes = await db.collection('user_tiers').where({ _openid: openidFromCloud }).limit(1).get()
  const cur = (curRes.data && curRes.data[0]) || {}
  if (Number(cur.expireAt) > now + 50 * 365 * U.DAY) {
    return { errCode: 409, errMsg: '已是永久权益，无需重复购买' }
  }
  const next = U.applyRedeem(cur, plan, mode, now)
  if (next.blocked) {
    const fmt = (ts) => new Date(ts).toISOString().slice(0, 10)
    return {
      errCode: 409,
      errMsg: `当前 ${next.fromTier === 2 ? 'fansplus' : 'fans'} 有效期内无法购买更低档位，请在 ${fmt(next.currentEnd)} 之后再购买`,
    }
  }
  if (next.needChoice) {
    return {
      errCode: 0,
      needChoice: true,
      fromTier: next.fromTier,
      toTier: next.toTier,
      currentEnd: next.currentEnd,
    }
  }

  if (!code) return { errCode: 400, errMsg: '缺少登录凭证，请重试' }

  // 换取 session_key（用户态签名用）
  let sess
  try {
    sess = await U.code2Session(code)
  } catch (e) {
    return { errCode: 500, errMsg: '登录态获取失败，请重试' }
  }
  if (!sess || !sess.session_key) {
    return { errCode: 500, errMsg: '登录态获取失败，请重试' }
  }
  const openid = sess.openid || openidFromCloud

  const productId = U.productIdOf(planId, platform)
  const goodsPrice = platform === 'ios' ? (plan.feeIos || plan.fee) : plan.fee
  const outTradeNo = 'X' + Date.now() + Math.floor(Math.random() * 900 + 100)
  const attach = JSON.stringify({ planId, mode: mode || 'now' })

  const signData = JSON.stringify({
    offerId: U.offerId(),
    buyQuantity: 1,
    env: U.envNum(),
    currencyType: 'CNY',
    productId,
    goodsPrice,
    outTradeNo,
    attach,
  })
  const paySig = U.paySig('requestVirtualPayment', signData)
  const signature = U.signature(signData, sess.session_key)

  await db.collection('pay_orders').add({
    data: {
      _openid: openidFromCloud,
      openid,
      orderNo: outTradeNo,
      planId,
      productId,
      platform,
      tier: plan.tier,
      days: plan.days,
      mode: mode || 'now',
      totalFee: goodsPrice,
      status: 'pending',
      env: U.envNum(),
      attach,
      createdAt: db.serverDate(),
    },
  })

  return {
    errCode: 0,
    orderNo: outTradeNo,
    payData: {
      signData,
      paySig,
      signature,
      mode: 'short_series_goods',
    },
  }
}


exports.main = async (event = {}) => {
  try {
    return await handle(event)
  } catch (e) {
    console.error('[xpayOrder] 执行异常', e)
    return { errCode: 500, errMsg: '服务异常：' + ((e && e.message) || e) }
  }
}
