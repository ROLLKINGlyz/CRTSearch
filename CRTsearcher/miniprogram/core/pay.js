// 云开发环境与用户档位
//
// 本文件只负责云环境配置与用户档位查询。

// 'cloud' = 走云开发（云函数 + 云数据库）；'mock' = 本地模拟（仅开发调试用）
const PAY_MODE = 'cloud'

// 云开发环境 ID（云开发控制台 → 设置 → 环境设置）
const CLOUD_ENV = 'cloud1-d5g4bw0bc399e486c'

// 拉取服务端档位（含「到期后排队生效」的信息）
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

module.exports = { fetchServerSubscription, PAY_MODE, CLOUD_ENV }
