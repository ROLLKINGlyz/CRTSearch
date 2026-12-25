const crypto = require('crypto')
const https = require('https')

const DAY = 86400000
const PERMANENT_EXPIRE = 4102444800000

// 可购买套餐（与 miniprogram/config/tiers.js 保持一致；单位：分）
const PURCHASABLE = {
  pro_month: { tier: 1, days: 30, fee: 300, feeIos: 400 },
  pro_quarter: { tier: 1, days: 90, fee: 900, feeIos: 1100 },
  promax_month: { tier: 2, days: 30, fee: 500, feeIos: 600 },
  promax_quarter: { tier: 2, days: 90, fee: 1500, feeIos: 1800 },
  promax_year: { tier: 2, days: 365, fee: 4000, feeIos: 4600 },
}

function envNum() {
  return Number(process.env.XPAY_ENV || 0) || 0
}

function offerId() {
  return process.env.XPAY_OFFER_ID || '1450781702'
}

function appKey() {
  if (envNum() === 1) return process.env.XPAY_APPKEY_SANDBOX || ''
  return process.env.XPAY_APPKEY_PROD || process.env.XPAY_APPKEY || ''
}

function appId() {
  return process.env.WX_APPID || 'wx5ac25ca62ffd34a1'
}

function appSecret() {
  return process.env.WX_APPSECRET || ''
}

function productIdOf(planId, platform) {
  // iOS 用单独的道具（价格已含 12% Apple 佣金）；可用 XPAY_PRODUCT_IDS_IOS 覆盖
  try {
    if (platform === 'ios' && process.env.XPAY_PRODUCT_IDS_IOS) {
      const map = JSON.parse(process.env.XPAY_PRODUCT_IDS_IOS)
      if (map && map[planId]) return String(map[planId])
    }
    if (process.env.XPAY_PRODUCT_IDS) {
      const map = JSON.parse(process.env.XPAY_PRODUCT_IDS)
      if (map && map[planId]) return String(map[planId])
    }
  } catch (e) {}
  if (platform === 'ios') return planId + '_ios'
  return planId
}

function hmac(secret, msg) {
  return crypto.createHmac('sha256', secret).update(msg).digest('hex')
}

function paySig(uri, body, key) {
  return hmac(key || appKey(), uri + '&' + body)
}

function signature(signData, sessionKey) {
  return hmac(sessionKey, signData)
}

function getJson(url) {
  return new Promise((resolve, reject) => {
    https.get(url, (res) => {
      let data = ''
      res.on('data', (c) => { data += c })
      res.on('end', () => {
        try { resolve(JSON.parse(data)) } catch (e) { resolve({ raw: data }) }
      })
    }).on('error', reject)
  })
}

function postJson(url, body, headers) {
  return new Promise((resolve, reject) => {
    const req = https.request(url, {
      method: 'POST',
      headers: Object.assign({ 'Content-Type': 'application/json' }, headers || {}),
    }, (res) => {
      let data = ''
      res.on('data', (c) => { data += c })
      res.on('end', () => {
        try { resolve(JSON.parse(data)) } catch (e) { resolve({ raw: data }) }
      })
    })
    req.on('error', reject)
    req.write(body)
    req.end()
  })
}

async function code2Session(code) {
  const url = `https://api.weixin.qq.com/sns/jscode2session?appid=${appId()}&secret=${appSecret()}&js_code=${code}&grant_type=authorization_code`
  const r = await getJson(url)
  return r || {}
}

let _token = null
let _tokenExp = 0
async function accessToken() {
  if (_token && Date.now() < _tokenExp - 60000) return _token
  const url = `https://api.weixin.qq.com/cgi-bin/token?grant_type=client_credential&appid=${appId()}&secret=${appSecret()}`
  const r = await getJson(url)
  if (r && r.access_token) {
    _token = r.access_token
    _tokenExp = Date.now() + (Number(r.expires_in) || 7200) * 1000
    return _token
  }
  throw new Error((r && (r.errmsg || r.raw)) || '获取 access_token 失败')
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

// 发货：按订单记录把权益发给 openid（事务 + 幂等）
async function fulfill(db, order, openid, wxOrderId) {
  if (!order) return { ok: false, reason: 'order not found' }

  const now = Date.now()
  return db.runTransaction(async (t) => {
    const oRes = await t.collection('pay_orders').doc(order._id).get()
    const o = oRes.data || {}
    if (o.status === 'paid') return { ok: true, already: true }

    const tierColl = t.collection('user_tiers')
    const curRes = await tierColl.where({ _openid: openid }).limit(1).get()
    const cur = (curRes.data && curRes.data[0]) || null

    let next = applyRedeem(cur || {}, { tier: o.tier, days: o.days }, o.mode || 'now', now)
    if (next.blocked || next.needChoice) {
      const curExpire = Number(cur && cur.expireAt) || 0
      const base = Number(o.tier) <= (Number(cur && cur.tier) || 0) && curExpire > now ? curExpire : now
      next = {
        tier: Math.max(Number(cur && cur.tier) || 0, Number(o.tier)),
        expireAt: base + Number(o.days) * DAY,
        pendingTier: Number(cur && cur.pendingTier) || 0,
        pendingStartAt: Number(cur && cur.pendingStartAt) || 0,
        pendingDays: Number(cur && cur.pendingDays) || 0,
      }
    }

    const payload = {
      tier: next.tier,
      expireAt: next.expireAt,
      pendingTier: next.pendingTier || 0,
      pendingStartAt: next.pendingStartAt || 0,
      pendingDays: next.pendingDays || 0,
      updatedAt: db.serverDate(),
    }

    if (cur) {
      await tierColl.doc(cur._id).update({ data: payload })
    } else {
      await tierColl.add({ data: Object.assign({ _openid: openid, createdAt: db.serverDate() }, payload) })
    }

    await t.collection('pay_orders').doc(o._id).update({
      data: {
        status: 'paid',
        wxOrderId: wxOrderId || '',
        paidAt: db.serverDate(),
      },
    })
    return { ok: true, tier: payload.tier }
  })
}

module.exports = {
  DAY,
  PERMANENT_EXPIRE,
  PURCHASABLE,
  envNum,
  offerId,
  appKey,
  appId,
  appSecret,
  productIdOf,
  hmac,
  paySig,
  signature,
  getJson,
  postJson,
  code2Session,
  accessToken,
  effectiveSub,
  applyRedeem,
  fulfill,
}
