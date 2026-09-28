import https from 'https'
import os from 'os'
import { execFile } from 'child_process'

const LOOKUP_URLS = ['https://api.ipify.org', 'https://ifconfig.me/ip']

function fetchText(rawUrl: string): Promise<string> {
  const url = new URL(rawUrl)
  return new Promise((resolve, reject) => {
    const req = https.request(
      url,
      { method: 'GET', timeout: 8000, headers: { 'User-Agent': 'jianzhan-zhiniao' } },
      (res) => {
        const chunks: Buffer[] = []
        res.on('data', (chunk: Buffer) => chunks.push(chunk))
        res.on('end', () => {
          if ((res.statusCode || 0) >= 400) {
            reject(new Error(`查询公网 IP 失败 HTTP ${res.statusCode}`))
            return
          }
          resolve(Buffer.concat(chunks).toString('utf8').trim())
        })
      }
    )
    req.on('timeout', () => {
      req.destroy()
      reject(new Error('查询公网 IP 超时'))
    })
    req.on('error', (error) => reject(new Error(error.message || '查询公网 IP 失败')))
    req.end()
  })
}

function isIp(value: string): boolean {
  return /^(\d{1,3}\.){3}\d{1,3}$/.test(value) || /^[0-9a-f:]+$/i.test(value)
}

function lanIpv4(): string {
  const skipName = /loopback|virtual|vmware|vbox|hyper-v|vethernet|wsl|vpn|tun|tap|bluetooth|pseudo|zerotier|tailscale/i
  const candidates: { address: string; preferred: boolean }[] = []
  for (const [name, addrs] of Object.entries(os.networkInterfaces())) {
    for (const addr of addrs || []) {
      const family = String(addr.family)
      if (family !== 'IPv4' && family !== '4') continue
      if (addr.internal || addr.address.startsWith('169.254.')) continue
      candidates.push({ address: addr.address, preferred: !skipName.test(name) })
    }
  }
  return candidates.find((item) => item.preferred)?.address || candidates[0]?.address || ''
}

function defaultInterface(): Promise<string> {
  return new Promise((resolve) => {
    execFile(
      'powershell.exe',
      [
        '-NoProfile',
        '-Command',
        "(Find-NetRoute -RemoteIPAddress 1.1.1.1 | Where-Object DestinationPrefix -eq '0.0.0.0/0' | Select-Object -First 1 -ExpandProperty InterfaceAlias)"
      ],
      { timeout: 8000, windowsHide: true },
      (_error, stdout) => resolve(String(stdout || '').replace(/\0/g, '').trim())
    )
  })
}

export async function lookupLocalAddress(): Promise<{ publicIp: string; lanIp: string; via: string }> {
  let lastError = '查询公网 IP 失败'
  const via = await defaultInterface()
  for (const url of LOOKUP_URLS) {
    try {
      const ip = (await fetchText(url)).split(/\s+/)[0] || ''
      if (isIp(ip)) return { publicIp: ip, lanIp: lanIpv4(), via }
      lastError = '公网 IP 格式无法识别'
    } catch (error) {
      lastError = error instanceof Error ? error.message : lastError
    }
  }
  throw new Error(lastError)
}
