import { accountFile } from '../auth/userScope'
import { appendVaultText } from '../auth/VaultService'

export function imageGenLogPath(): string {
  return accountFile('image-gen.log')
}

export function imageGenNote(line: string): void {
  const text = `${new Date().toISOString()} ${line}\n`
  console.log(line)
  appendVaultText(imageGenLogPath(), text)
}
