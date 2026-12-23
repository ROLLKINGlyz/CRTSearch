// 套餐与档位配置
// 档位配置：高级功能的权益分组与有效期规则（粉丝解锁）。
// 兑换码由作者发放，用户在小程序内输入兑换码解锁对应时长。

// 永久档位的到期时间：2100-01-01，页面会显示成「永久」
const PERMANENT_EXPIRE = 4102444800000

const DAY = 86400000

const PLANS = {
  promax_month: {
    id: 'promax_month',
    name: '月度 fansplus',
    tier: 2,
    days: 30,
    price: 5,
    priceIos: 6,
    tag: '月付',
    desc: '全部功能 · 30 天',
    highlight: false,
  },
  pro_month: {
    id: 'pro_month',
    name: '月度 fans',
    tier: 1,
    days: 30,
    price: 3,
    priceIos: 4,
    tag: '月付',
    desc: '解锁实时客流、远期详情 · 30 天',
    highlight: false,
  },
  pro_quarter: {
    id: 'pro_quarter',
    name: '季度 fans',
    tier: 1,
    days: 90,
    price: 9,
    priceIos: 11,
    tag: '季付',
    desc: '解锁实时客流、远期详情 · 90 天',
    highlight: false,
  },
  promax_quarter: {
    id: 'promax_quarter',
    name: '季度 fansplus',
    tier: 2,
    days: 90,
    price: 15,
    priceIos: 18,
    tag: '推荐',
    desc: '全部功能 · 90 天',
    highlight: false,
  },
  promax_year: {
    id: 'promax_year',
    name: '年度 fansplus',
    tier: 2,
    days: 365,
    price: 40,
    priceIos: 46,
    tag: '最划算',
    desc: '全部功能 · 365 天',
    highlight: false,
  },
  // 7 日体验码（仅兑换码发放，不在解锁页展示）
  pro_trial7: {
    id: 'pro_trial7',
    name: 'fans 7日体验',
    tier: 1,
    days: 7,
    price: 0,
    tag: '体验',
    desc: 'fans 权益 · 7 天（兑换码专用）',
    highlight: false,
    hidden: true,
  },
  promax_trial7: {
    id: 'promax_trial7',
    name: 'fansplus 7日体验',
    tier: 2,
    days: 7,
    price: 0,
    tag: '体验',
    desc: 'fansplus 权益 · 7 天（兑换码专用）',
    highlight: false,
    hidden: true,
  },
  // 内部体验档位：不对用户展示，仅用于发放永久体验码
  internal: {
    id: 'internal',
    name: '永久体验 fansplus',
    tier: 2,
    days: 0,
    price: 0,
    tag: '内部',
    desc: '全部功能 · 永久（仅内部发放）',
    highlight: false,
    permanent: true,
    hidden: true,
  },
}

const TIER_MODULES = {
  0: ['construction', 'future-map', 'fare', 'line-models'],
  1: ['flow', 'future-plan'],
  2: ['history-compare', 'bus-transfer'],
}

// 计算此刻的真实档位：当前档位未过期就用当前档位；
// 过期后如果排着「等待生效」的档位且已到开始时间，就按排队的算
function effectiveSub(sub, now = Date.now()) {
  const s = sub || {}
  const tier = Number(s.tier) || 0
  const expireAt = Number(s.expireAt) || 0
  if (tier > 0 && expireAt > now) return { tier, expireAt, fromPending: false }

  const pTier = Number(s.pendingTier) || 0
  const pStart = Number(s.pendingStartAt) || 0
  const pDays = Number(s.pendingDays) || 0
  if (pTier > 0 && pStart > 0 && now >= pStart) {
    const end = pStart + pDays * DAY
    if (now < end) return { tier: pTier, expireAt: end, fromPending: true }
  }
  return { tier: 0, expireAt: 0, fromPending: false }
}

// 兑换/续期规则：
//   低档码 + 当前高档仍在有效期 → 拒绝（等高档结束再兑换）
//   同档 → 累加时长（若有排队，排队的开始时间一起顺延）
//   升档 → 返回 needChoice，让调用方询问「立刻覆盖」还是「到期后开始」
//        mode = 'now' 立刻覆盖；mode = 'wait' 排队到当前到期后开始
function applyRedeem(sub, plan, mode, now = Date.now()) {
  const s = sub || {}
  const cur = effectiveSub(s, now)

  // 永久体验码：直接终身
  if (plan && plan.permanent) {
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
    const expireAt = base + plan.days * DAY
    const pStart = Number(s.pendingStartAt) || 0
    return {
      tier: plan.tier,
      expireAt,
      // 当前档位顺延了，排队的开始时间也要顺延
      pendingTier: Number(s.pendingTier) || 0,
      pendingStartAt: pStart > 0 ? pStart + plan.days * DAY : 0,
      pendingDays: Number(s.pendingDays) || 0,
    }
  }

  // 升档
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

  // wait：当前档位不动，新档位排在当前到期之后
  return {
    tier: cur.tier,
    expireAt: cur.expireAt,
    pendingTier: plan.tier,
    pendingDays: plan.days,
    pendingStartAt: cur.expireAt,
  }
}

// 兼容旧调用：同档或更高档续期累加，升档从当下重算
function computeRenew(current, plan, now = Date.now()) {
  const r = applyRedeem(current, plan, 'now', now)
  return { tier: r.tier, expireAt: r.expireAt }
}

// 面向用户展示的档位（过滤掉内部档位）
function publicPlans() {
  return Object.values(PLANS).filter((p) => !p.hidden)
}

module.exports = {
  PLANS,
  TIER_MODULES,
  computeRenew,
  effectiveSub,
  applyRedeem,
  publicPlans,
  PERMANENT_EXPIRE,
}
