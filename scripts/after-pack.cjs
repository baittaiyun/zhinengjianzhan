// 本机电脑管家会拦截直接改 .exe 的资源，刚生成的文件还会被扫描锁住：先改名成 .tmp，失败就等几秒重试。
const fs = require('fs')
const path = require('path')
const { execFileSync } = require('child_process')

function rceditPath() {
  const cache = process.env.ELECTRON_BUILDER_CACHE || path.join(process.env.LOCALAPPDATA || '', 'electron-builder', 'Cache')
  const dir = path.join(cache, 'winCodeSign')
  for (const name of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
    const file = path.join(dir, name, 'rcedit-x64.exe')
    if (fs.existsSync(file)) return file
  }
  throw new Error('找不到 rcedit-x64.exe，请先正常打包一次让 electron-builder 下载 winCodeSign')
}

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return
  const info = context.packager.appInfo
  const exe = path.join(context.appOutDir, `${info.productFilename}.exe`)
  const tmp = path.join(context.appOutDir, 'app-rcedit.tmp')
  const icon = path.join(context.packager.projectDir, 'resources', 'icon.ico')
  const version = info.version
  const args = [
    tmp,
    '--set-icon', icon,
    '--set-file-version', version,
    '--set-product-version', `${version}.0`,
    '--set-version-string', 'FileDescription', info.productName,
    '--set-version-string', 'ProductName', info.productName,
    '--set-version-string', 'InternalName', info.productName,
    '--set-version-string', 'CompanyName', info.companyName || '',
    '--set-version-string', 'LegalCopyright', info.copyright || '',
    '--set-version-string', 'OriginalFilename', `${info.productFilename}.exe`
  ]
  fs.renameSync(exe, tmp)
  try {
    const rcedit = rceditPath()
    for (let i = 1; ; i++) {
      try {
        execFileSync(rcedit, args, { stdio: 'inherit' })
        break
      } catch (e) {
        if (i >= 20) throw e
        console.log(`  rcedit 第 ${i} 次没写进去，3 秒后重试`)
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 3000)
      }
    }
  } finally {
    fs.renameSync(tmp, exe)
  }
}
