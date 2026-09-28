export type WorkspaceFile = {
  path: string
  content: string
}

export type IpcOk<T> = { ok: true; data: T }
export type IpcFail = { ok: false; code: string; message: string }
export type IpcResult<T> = IpcOk<T> | IpcFail

export async function getWorkspacePath(): Promise<IpcResult<{ path: string }>> {
  return window.electronAPI.workspace.getPath()
}

export async function readWorkspaceFile(rel: string): Promise<IpcResult<WorkspaceFile>> {
  return window.electronAPI.workspace.read(rel)
}

export async function writeWorkspaceFile(
  rel: string,
  content: string
): Promise<IpcResult<{ path: string }>> {
  return window.electronAPI.workspace.write({ path: rel, content })
}
