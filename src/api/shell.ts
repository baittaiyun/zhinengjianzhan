/** 用系统默认浏览器打开链接（Electron shell.openExternal） */
export async function openExternal(url: string): Promise<void> {
  await window.electronAPI.shell.openExternal(url)
}
