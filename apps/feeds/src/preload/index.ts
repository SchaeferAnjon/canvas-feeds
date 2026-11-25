/**
 * 界面能调的：只放过 fe: 开头的通道（主进程 main/index.ts 的 registerIpc），带类型的一层在 renderer/api.ts。
 */
import { contextBridge, ipcRenderer } from 'electron'
import { familyApi } from '../../../notes/src/preload/family'

const ok = (ch: string) => {
  if (!/^fe:[A-Za-z]+$/.test(ch)) throw new Error(`不认识的通道 ${ch}`)
  return ch
}

contextBridge.exposeInMainWorld('fe', {
  invoke: (ch: string, ...a: unknown[]) => ipcRenderer.invoke(ok(ch), ...a),
  on: (ch: string, cb: (...a: unknown[]) => void) => {
    const f = (_e: unknown, ...a: unknown[]) => cb(...a)
    ipcRenderer.on(ok(ch), f)
    return () => void ipcRenderer.off(ch, f)
  },
})

/** 设置 › 软件家族：和画布笔记同一套（main/family.ts、preload/family.ts 都是画布笔记那份） */
contextBridge.exposeInMainWorld('cnFamily', familyApi)
