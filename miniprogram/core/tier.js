const { TIER_MODULES, PERMANENT_EXPIRE, effectiveSub } = require('../config/tiers')

const STORAGE_KEY = 'subscription'

function getLocalSubscription() {
  const s = wx.getStorageSync(STORAGE_KEY)
  if (!s || typeof s !== 'object') {
    return { tier: 0, expireAt: 0, pendingTier: 0, pendingStartAt: 0, pendingDays: 0 }
  }
  return {
    tier: Number(s.tier) || 0,
    expireAt: Number(s.expireAt) || 0,
    pendingTier: Number(s.pendingTier) || 0,
    pendingStartAt: Number(s.pendingStartAt) || 0,
    pendingDays: Number(s.pendingDays) || 0,
  }
}

function setLocalSubscription(sub) {
  const s = sub || {}
  wx.setStorageSync(STORAGE_KEY, {
    tier: Math.max(0, Math.min(2, Number(s.tier) || 0)),
    expireAt: Number(s.expireAt) || 0,
    pendingTier: Math.max(0, Math.min(2, Number(s.pendingTier) || 0)),
    pendingStartAt: Number(s.pendingStartAt) || 0,
    pendingDays: Number(s.pendingDays) || 0,
  })
}

// 当前真实生效的档位（会把「到期后排队生效」的档位算进去）
function getEffectiveTier() {
  return effectiveSub(getLocalSubscription(), Date.now()).tier
}

// 当前生效档位的到期时间
function getEffectiveEnd() {
  return effectiveSub(getLocalSubscription(), Date.now()).expireAt
}

// 排队等待中的档位（如果有）
function getPending() {
  const s = getLocalSubscription()
  if (!s.pendingTier || !s.pendingStartAt) return null
  return {
    tier: s.pendingTier,
    startAt: s.pendingStartAt,
    endAt: s.pendingStartAt + s.pendingDays * 86400000,
  }
}

function getUnlockedIds(tier) {
  const ids = new Set(TIER_MODULES[0] || [])
  for (let t = 1; t <= tier; t++) {
    (TIER_MODULES[t] || []).forEach((id) => ids.add(id))
  }
  return Array.from(ids)
}

function canAccess(moduleId) {
  return getUnlockedIds(getEffectiveTier()).includes(moduleId)
}

function requireTier(moduleId) {
  if (canAccess(moduleId)) return true
  wx.navigateTo({ url: '/pages/recharge/index' })
  return false
}

async function syncFromServer() {
  const pay = require('./pay')
  const server = await pay.fetchServerSubscription()
  if (!server) return false
  // 以服务端为准：服务端已按服务器时间计算过期与排队
  setLocalSubscription(server)
  return true
}

const getUserTier = getEffectiveTier

function isPermanent(sub) {
  const s = sub || getLocalSubscription()
  return Number(s.expireAt) >= PERMANENT_EXPIRE
}

function formatExpireAt(ts) {
  if (!ts) return '—'
  if (Number(ts) >= PERMANENT_EXPIRE) return '永久'
  const d = new Date(ts)
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

module.exports = {
  getLocalSubscription,
  setLocalSubscription,
  getEffectiveTier,
  getEffectiveEnd,
  getPending,
  getUserTier,
  getUnlockedIds,
  canAccess,
  requireTier,
  syncFromServer,
  formatExpireAt,
  isPermanent,
}
