const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('jingyulangShell', {
  isElectron: true,
  setSize: (width, height) => ipcRenderer.invoke('jingyulang:set-size', { width, height }),
  getBounds: () => ipcRenderer.invoke('jingyulang:get-bounds'),
  setPosition: (x, y) => ipcRenderer.invoke('jingyulang:set-position', { x, y }),
  beginDrag: () => ipcRenderer.send('jingyulang:drag-start'),
  endDrag: () => ipcRenderer.send('jingyulang:drag-end'),
  setMouseThrough: (ignore) => ipcRenderer.send('jingyulang:mouse-through', Boolean(ignore)),
  isMouseThrough: () => ipcRenderer.invoke('jingyulang:get-mouse-through'),
  setContentHeight: (height) => ipcRenderer.invoke('jingyulang:set-content-height', { height }),
  setContentWidth: (width) => ipcRenderer.invoke('jingyulang:set-content-width', { width }),
  onCursor: (callback) => {
    const listener = (_event, point) => callback(point)
    ipcRenderer.on('jingyulang:cursor', listener)
    return () => ipcRenderer.removeListener('jingyulang:cursor', listener)
  },
  focus: () => ipcRenderer.send('jingyulang:focus'),
  close: () => ipcRenderer.send('jingyulang:close'),
})
