const FALLBACK = require('../config/changelog')

// 统一版本号来源：优先「上传时填写的版本号」，读不到再用 config/changelog.js
// 注意：开发者工具的「开发版/体验版」不一定返回上传版本号，所以必须有兜底，
// 否则关于页会显示「未知版本」，和更新弹窗对不上。
function getUploadVersion() {
  try {
    const acc = wx.getAccountInfoSync && wx.getAccountInfoSync()
    const mp = acc && acc.miniProgram
    return (mp && mp.version) || ''
  } catch (e) {
    return ''
  }
}

function getVersion() {
  return getUploadVersion() || FALLBACK.version || ''
}

function getEnvLabel() {
  try {
    const acc = wx.getAccountInfoSync && wx.getAccountInfoSync()
    const env = acc && acc.miniProgram && acc.miniProgram.envVersion
    if (env === 'release') return '正式版'
    if (env === 'trial') return '体验版'
    return '开发版'
  } catch (e) {
    return ''
  }
}

module.exports = { getVersion, getUploadVersion, getEnvLabel }
