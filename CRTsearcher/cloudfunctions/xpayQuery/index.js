const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

const U = require('./util')

// 调用 query_order 查询一笔订单，已支付待发货/发货中就补发
async function queryOne(db, order) {
  if (!order || order.status === 'paid') return { paid: true, delivered: false }
  const openid = order.openid || order._openid || ''
  if (!openid) return { paid: false }

  const token = await U.accessToken()
  const env = U.envNum()
  const body = JSON.stringify({ openid, env, order_id: order.orderNo })
  const sig = U.paySig('/xpay/query_order', body)
  const url = `https://api.weixin.qq.com/xpay/query_order?access_token=${encodeURIComponent(token)}&pay_sig=${sig}`
  const r = await U.postJson(url, body)
  if (!r || r.errcode !== 0) {
    return { paid: false, errMsg: (r && (r.errmsg || r.raw)) || '查询订单失败' }
  }
  const st = Number(r.order && r.order.status)
  if (st === 2 || st === 3 || st === 4) {
    await U.fulfill(db, order, openid, (r.order && r.order.wx_order_id) || '')
    return { paid: true, delivered: true, status: st }
  }
  return { paid: false, status: st }
}

exports.main = async (event = {}) => {
  const db = cloud.database()
  const orderNo = String(event.orderNo || '')
  const openidLocal = cloud.getWXContext().OPENID

  // 1) 小程序端：查某一笔订单
  if (orderNo) {
    let order = null
    try {
      const res = await db.collection('pay_orders').where({ orderNo }).limit(1).get()
      order = (res.data && res.data[0]) || null
    } catch (e) {}
    if (!order) return { errCode: 404, errMsg: '订单不存在' }
    if (order._openid && openidLocal && order._openid !== openidLocal) {
      return { errCode: 403, errMsg: '无权查询该订单' }
    }
    if (order.status === 'paid') return { errCode: 0, paid: true, status: 4 }
    try {
      const r = await queryOne(db, order)
      return {
        errCode: r.errMsg ? 500 : 0,
        errMsg: r.errMsg || '',
        paid: !!r.paid,
        status: r.status,
      }
    } catch (e) {
      console.error('[xpayQuery] 失败', e)
      return { errCode: 500, errMsg: '查询订单失败' }
    }
  }

  // 2) 定时触发器：扫描最近的待支付订单补发（无需消息推送）
  try {
    const _ = db.command
    const since = new Date(Date.now() - 7 * 24 * 3600 * 1000)
    const res = await db.collection('pay_orders')
      .where({ status: 'pending', createdAt: _.gt(since) })
      .orderBy('createdAt', 'desc')
      .limit(50)
      .get()
    const list = res.data || []
    let delivered = 0
    for (const order of list) {
      try {
        const r = await queryOne(db, order)
        if (r.delivered) delivered += 1
      } catch (e) {
        console.warn('[xpayQuery] 扫描单笔失败', order.orderNo, e)
      }
    }
    return { errCode: 0, checked: list.length, delivered }
  } catch (e) {
    console.error('[xpayQuery] 定时扫描失败', e)
    return { errCode: 500, errMsg: '扫描失败' }
  }
}
