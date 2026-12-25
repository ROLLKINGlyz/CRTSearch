const cloud = require('wx-server-sdk')
const crypto = require('crypto')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

const U = require('./util')

function sha1(str) {
  return crypto.createHash('sha1').update(str).digest('hex')
}

// 微信消息推送签名：sha1(sort(token, timestamp, nonce))
function verifyPush(query) {
  const token = process.env.XPAY_PUSH_TOKEN || ''
  if (!token) return true // 未配置 Token 时不校验（仅调试）
  const q = query || {}
  const arr = [token, String(q.timestamp || ''), String(q.nonce || '')].sort().join('')
  return sha1(arr) === String(q.signature || '')
}

function parseXml(xml) {
  const get = (tag) => {
    const m = xml.match(new RegExp('<' + tag + '>([\\s\\S]*?)</' + tag + '>'))
    return m ? m[1].trim() : ''
  }
  const getCdata = (tag) => {
    const v = get(tag)
    return v.replace(/^<!\[CDATA\[/, '').replace(/\]\]>$/, '').trim()
  }
  return {
    Event: getCdata('Event'),
    OpenId: getCdata('OpenId'),
    OutTradeNo: getCdata('OutTradeNo'),
    Env: Number(getCdata('Env')) || 0,
    wxOrderId: getCdata('MchOrderNo'),
    ProductId: getCdata('ProductId'),
    Quantity: Number(getCdata('Quantity')) || 1,
  }
}

function fromEvent(event) {
  if (!event) return {}
  if (typeof event === 'string') return parseXml(event)
  if (event.xml || event.rawXml) return parseXml(event.xml || event.rawXml)
  if (event.body && typeof event.body === 'string' && event.body.indexOf('<xml') >= 0) {
    return parseXml(event.body)
  }
  const goods = event.GoodsInfo || {}
  const pay = event.WeChatPayInfo || {}
  return {
    Event: event.Event || event.event || '',
    OpenId: event.OpenId || event.openid || '',
    OutTradeNo: event.OutTradeNo || event.outTradeNo || '',
    Env: Number(event.Env) || 0,
    wxOrderId: pay.MchOrderNo || event.wxOrderId || '',
    ProductId: goods.ProductId || event.ProductId || '',
    Quantity: Number(goods.Quantity) || Number(event.Quantity) || 1,
  }
}

const OK_XML = '<xml><ErrCode>0</ErrCode><ErrMsg><![CDATA[success]]></ErrMsg></xml>'
const OK_JSON = { ErrCode: 0, ErrMsg: 'success' }

async function handlePush(rawText, isXml) {
  const data = fromEvent(rawText)
  const ok = isXml ? OK_XML : OK_JSON
  if (data.Event && data.Event !== 'xpay_goods_deliver_notify') return ok
  if (!data.OutTradeNo) return ok

  const db = cloud.database()
  let order = null
  try {
    const res = await db.collection('pay_orders')
      .where({ orderNo: data.OutTradeNo })
      .limit(1)
      .get()
    order = (res.data && res.data[0]) || null
  } catch (e) {
    console.error('[xpayNotify] 查订单失败', e)
    return { ErrCode: 1, ErrMsg: 'query order failed' }
  }
  if (!order) {
    console.warn('[xpayNotify] 未找到订单', data.OutTradeNo)
    return ok
  }

  try {
    const r = await U.fulfill(db, order, data.OpenId || order.openid, data.wxOrderId || '')
    if (!r || !r.ok) return { ErrCode: 1, ErrMsg: 'fulfill failed' }
  } catch (e) {
    console.error('[xpayNotify] 发货失败', e)
    return { ErrCode: 1, ErrMsg: 'fulfill error' }
  }
  return ok
}

exports.main = async (event) => {
  // 1) 云函数 URL 化 / HTTP 访问服务（消息推送配置里填这个地址）
  if (event && event.httpMethod) {
    const q = event.queryStringParameters || {}
    if (!verifyPush(q)) {
      return { statusCode: 401, headers: { 'Content-Type': 'text/plain' }, body: 'invalid signature' }
    }
    if (event.httpMethod.toUpperCase() === 'GET') {
      return {
        statusCode: 200,
        headers: { 'Content-Type': 'text/plain' },
        body: q.echostr || 'ok',
      }
    }
    let raw = event.body || ''
    if (event.isBase64Encoded) {
      try { raw = Buffer.from(raw, 'base64').toString('utf8') } catch (e) {}
    }
    const result = await handlePush(raw, raw.indexOf('<xml') >= 0)
    return {
      statusCode: 200,
      headers: { 'Content-Type': raw.indexOf('<xml') >= 0 ? 'application/xml' : 'application/json' },
      body: typeof result === 'string' ? result : JSON.stringify(result),
    }
  }

  // 2) 直接以云函数方式收到推送（调试 / 云函数消息推送）
  const isXml = typeof event === 'string' || !!(event && (event.xml || event.rawXml || (typeof event.body === 'string' && event.body.indexOf('<xml') >= 0)))
  return handlePush(event, isXml)
}
