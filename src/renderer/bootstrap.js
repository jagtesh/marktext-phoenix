import path from 'path'
import RendererPaths from './node/paths'

const isTauri = process.env.MARKTEXT_RUNTIME === 'tauri' || (typeof window !== 'undefined' && !!window.__TAURI__)

let electronLog = null
let electronIpc = null
let exceptionLogger = s => console.error(s)

const ensureElectronModules = () => {
  if (!electronIpc) {
    const electron = require('electron')
    electronIpc = electron.ipcRenderer
    electronLog = require('electron-log')
  }
  return { ipcRenderer: electronIpc, log: electronLog }
}

const configureLogger = () => {
  const { debug, paths, windowId } = global.marktext.env

  if (isTauri) {
    exceptionLogger = (...args) => console.error('[tauri-renderer]', ...args)
    return
  }

  const { log } = ensureElectronModules()
  log.transports.console.level = process.env.NODE_ENV === 'development' ? 'info' : false // mirror to window console
  log.transports.mainConsole = null
  log.transports.file.resolvePath = () => path.join(paths.logPath, `editor-${windowId}.log`)
  log.transports.file.level = debug ? 'debug' : 'info'
  log.transports.file.sync = false
  exceptionLogger = log.error
}

const parseUrlArgs = () => {
  const params = new URLSearchParams(window.location.search)
  const codeFontFamily = params.get('cff')
  const codeFontSize = params.get('cfs')
  const debug = params.get('debug') === '1'
  const hideScrollbar = params.get('hsb') === '1'
  const theme = params.get('theme')
  const titleBarStyle = params.get('tbs')
  const userDataPath = params.get('udp')
  const windowId = Number(params.get('wid'))
  const type = params.get('type')

  if (Number.isNaN(windowId)) {
    throw new Error('Error while parsing URL arguments: windowId!')
  }

  return {
    type,
    debug,
    userDataPath,
    windowId,
    initialState: {
      codeFontFamily,
      codeFontSize,
      hideScrollbar,
      theme,
      titleBarStyle
    }
  }
}

const bootstrapRenderer = () => {
  if (isTauri) {
    return bootstrapRendererTauri()
  }

  const { ipcRenderer } = ensureElectronModules()

  // Register renderer exception handler
  window.addEventListener('error', event => {
    if (event.error) {
      const { message, name, stack } = event.error
      const copy = {
        message,
        name,
        stack
      }

      exceptionLogger(event.error)

      // Pass exception to main process exception handler to show a error dialog.
      ipcRenderer.send('mt::handle-renderer-error', copy)
    } else {
      console.error(event)
    }
  })

  const {
    debug,
    initialState,
    userDataPath,
    windowId,
    type
  } = parseUrlArgs()
  const paths = new RendererPaths(userDataPath)
  const marktext = {
    initialState,
    env: {
      debug,
      paths,
      windowId,
      type
    },
    paths
  }
  global.marktext = marktext

  configureLogger()
}

const bootstrapRendererTauri = async () => {
  window.addEventListener('error', event => {
    if (event.error) {
      exceptionLogger(event.error)
    } else {
      console.error(event)
    }
  })

  const { invoke } = await import('@tauri-apps/api/tauri')
  const { ipcRenderer } = await import('electron')
  const state = await invoke('bootstrap_state')

  const marktext = {
    initialState: state.initialState || {},
    env: {
      debug: state.debug,
      paths: null,
      windowId: state.windowId,
      type: state.type
    },
    paths: null
  }

  try {
    const paths = new RendererPaths(state.userDataPath)
    marktext.paths = paths
    marktext.env.paths = paths
  } catch (err) {
    console.error('[tauri-bootstrap] Failed to initialize paths:', err)
  }

  global.marktext = marktext

  configureLogger()

  const bootstrapConfig = {
    addBlankTab: true,
    markdownList: [],
    lineEnding: 'lf',
    sideBarVisibility: false,
    tabBarVisibility: false,
    sourceCodeModeEnabled: false
  }

  ipcRenderer.emit('mt::bootstrap-editor', null, bootstrapConfig)
  ipcRenderer.emit('mt::window-active-status', null, { status: true })

  window.addEventListener('keydown', event => {
    if ((event.metaKey || event.ctrlKey) && String(event.key).toLowerCase() === 'o') {
      event.preventDefault()
      ipcRenderer.send('mt::cmd-open-file')
    }
  })
}

export default bootstrapRenderer
