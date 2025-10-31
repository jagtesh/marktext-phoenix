import { appWindow } from '@tauri-apps/api/window'

const notImplemented = (method) => {
  console.warn(`[tauri-remote] ${method} is not implemented yet.`)
}

const getCurrentWindow = () => ({
  minimize: () => appWindow.minimize(),
  close: () => appWindow.close(),
  setFullScreen: value => appWindow.setFullscreen(!!value),
  setSimpleFullScreen: value => appWindow.setFullscreen(!!value),
  isFullScreen: () => {
    notImplemented('isFullScreen')
    return false
  },
  isMaximized: () => {
    notImplemented('isMaximized')
    return false
  },
  maximize: () => appWindow.maximize(),
  unmaximize: () => appWindow.unmaximize(),
  focus: () => appWindow.setFocus(),
  bringToFront: () => appWindow.setFocus()
})

class RemoteMenuItem {
  constructor () {
    notImplemented('MenuItem')
  }
}

class RemoteMenu {
  constructor () {
    notImplemented('Menu')
  }

  static buildFromTemplate () {
    notImplemented('Menu.buildFromTemplate')
    return new RemoteMenu()
  }

  static getApplicationMenu () {
    notImplemented('Menu.getApplicationMenu')
    return new RemoteMenu()
  }

  popup () {
    notImplemented('Menu.popup')
  }
}

export {
  getCurrentWindow,
  RemoteMenu as Menu,
  RemoteMenuItem as MenuItem
}
