// Safe bridge between the page and the main process.
const { contextBridge, ipcRenderer, webUtils } = require('electron');
const I = (ch) => (...a) => ipcRenderer.invoke(ch, ...a);
contextBridge.exposeInMainWorld('api', {
  platform: process.platform,
  guns: { list: I('guns:list'), meta: I('guns:meta'), dir: I('guns:dir'), model: I('guns:model'), packDir: I('guns:packDir'), importPack: I('guns:importPack') },
  dlg: { open: I('dlg:open'), save: I('dlg:save'), dir: I('dlg:dir'), ask: I('dlg:ask') },
  fs: { read: I('fs:read'), write: I('fs:write'), writeText: I('fs:writeText'), exists: I('fs:exists'), del: I('fs:delete') },
  menu: { set: I('menu:set'), perf: I('menu:perf'), items: I('menu:items') }, update: { check: I('update:check'), install: I('update:install'), version: I('app:version') },
  onUpdate: (fn) => ipcRenderer.on('update', (_e, info) => fn(info)),
  gz: { pack: I('gz:pack'), unpack: I('gz:unpack') },
  user: { path: I('user:path'), readJson: I('user:readJson'), writeJson: I('user:writeJson') },
  shell: { open: I('shell:open') },
  app: { text: I('app:text'), root: I('app:root') },
  sys: { info: I('sys:info'), mem: I('sys:mem'), gpumem: I('sys:gpumem') },
  win: { title: I('win:title'), close: I('win:close') },
  clip: { image: I('clip:image'), writeImage: I('clip:writeImage'), edit: I('clip:edit') },
  test: { capture: I('test:capture'), done: I('test:done') },
  log: (...a) => ipcRenderer.send('log', ...a.map(String)),
  onMenu: (fn) => ipcRenderer.on('menu', (_e, cmd, arg) => fn(cmd, arg)),
  filePath: (file) => webUtils.getPathForFile(file),
});
