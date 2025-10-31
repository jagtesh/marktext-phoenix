import { invoke } from '@tauri-apps/api/tauri'
import { appWindow } from '@tauri-apps/api/window'
import { open } from '@tauri-apps/api/shell'
import { readText, writeText } from '@tauri-apps/api/clipboard'

const localListeners = new Map()
const warnedChannels = new Set()

const createEvent = channel => ({ sender: ipcRenderer, channel })

const registerListener = (channel, listener) => {
  if (!localListeners.has(channel)) {
    localListeners.set(channel, new Set())
  }
  localListeners.get(channel).add(listener)
}

const unregisterListener = (channel, listener) => {
  const listeners = localListeners.get(channel)
  if (!listeners) return
  listeners.delete(listener)
  if (listeners.size === 0) {
    localListeners.delete(channel)
  }
}

const emitToListeners = (channel, ...args) => {
  const listeners = localListeners.get(channel)
  if (!listeners) return
  for (const listener of Array.from(listeners)) {
    try {
      listener(createEvent(channel), ...args)
    } catch (error) {
      console.error(`[ipcRenderer] listener error on ${channel}`, error)
    }
  }
}

const noopSendChannels = new Set([
  'mt::ask-for-image-auto-path',
  'mt::ask-for-modify-image-folder-path',
  'mt::ask-for-open-project-in-sidebar',
  'mt::ask-for-user-data',
  'mt::ask-for-user-preference',
  'mt::check-for-update',
  'mt::cmd-import-file',
  'mt::cmd-open-folder',
  'mt::editor-selection-changed',
  'mt::format-link-click',
  'mt::handle-renderer-error',
  'mt::keybinding-debug-dump-keyboard-info',
  'mt::make-screenshot',
  'mt::NEED_UPDATE',
  'mt::open-file',
  'mt::open-file-by-window-id',
  'mt::open-setting-window',
  'mt::rename',
  'mt::request-keybindings',
  'mt::response-export',
  'mt::response-file-move-to',
  'mt::response-file-save',
  'mt::response-file-save-as',
  'mt::response-print',
  'mt::save-and-close-tabs',
  'mt::save-tabs',
  'mt::select-default-directory-to-open',
  'mt::set-user-data',
  'mt::set-user-preference',
  'mt::update-format-menu',
  'mt::update-line-ending-menu',
  'mt::update-sidebar-menu',
  'mt::view-layout-changed',
  'mt::window-tab-closed',
  'mt::window-toggle-always-on-top',
  'mt::window::drop'
])

const invokeHandlers = {
  'mt::spellchecker-set-enabled': async enabled => enabled,
  'mt::spellchecker-switch-language': async lang => lang,
  'mt::spellchecker-get-available-dictionaries': async () => [],
  'mt::spellchecker-get-custom-dictionary-words': async () => [],
  'mt::spellchecker-remove-word': async () => true,
  'mt::keybinding-get-keyboard-info': async () => ({
    layout: 'generic',
    platform: typeof navigator !== 'undefined' && navigator.platform ? navigator.platform : 'unknown'
  }),
  'mt::keybinding-get-pref-keybindings': async () => ({}),
  'mt::keybinding-save-user-keybindings': async () => ({ success: false }),
  'mt::fs-trash-item': async () => {
    throw new Error('fs-trash-item is not implemented in the Tauri runtime yet.')
  }
}

const sendHandlers = {
  'mt::cmd-open-file': async () => {
    try {
      const result = await invoke('open_markdown_dialog')
      if (result && typeof result === 'object') {
        emitToListeners('mt::open-new-tab', result, {}, true)
      }
    } catch (error) {
      console.error('[ipc_send] open-file failed', error)
    }
  },
  'mt::new-untitled-tab': () => {
    emitToListeners('mt::new-untitled-tab', true, '')
  },
  'mt::cmd-close-window': () => {
    appWindow.close().catch(error => console.error('[ipc_send] close-window failed', error))
  },
  'mt::close-window': () => {
    appWindow.close().catch(error => console.error('[ipc_send] close-window failed', error))
  }
}

const ipcRenderer = {
  invoke (channel, ...args) {
    const handler = invokeHandlers[channel]
    if (handler) {
      try {
        return Promise.resolve(handler(...args))
      } catch (error) {
        return Promise.reject(error)
      }
    }
    return invoke('ipc_invoke', { channel, args })
  },
  send (channel, ...args) {
    if (noopSendChannels.has(channel)) {
      return undefined
    }

    const handler = sendHandlers[channel]
    if (handler) {
      try {
        const maybePromise = handler(...args)
        if (maybePromise && typeof maybePromise.then === 'function') {
          maybePromise.catch(error => console.error(`[ipc_send] handler error on ${channel}`, error))
        }
      } catch (error) {
        console.error(`[ipc_send] handler error on ${channel}`, error)
      }
      return undefined
    }

    if (!warnedChannels.has(channel)) {
      console.warn(`[ipc_send] Channel "${channel}" is not implemented in the Tauri runtime yet.`)
      warnedChannels.add(channel)
    }

    invoke('ipc_send', { channel, args }).catch(() => {})
    return undefined
  },
  on (channel, listener) {
    registerListener(channel, listener)
    return () => unregisterListener(channel, listener)
  },
  once (channel, listener) {
    const onceListener = (event, ...args) => {
      unregisterListener(channel, onceListener)
      listener(event, ...args)
    }
    registerListener(channel, onceListener)
    return () => unregisterListener(channel, onceListener)
  },
  removeListener (channel, listener) {
    unregisterListener(channel, listener)
  },
  removeAllListeners (channel) {
    if (typeof channel === 'string') {
      localListeners.delete(channel)
    } else {
      localListeners.clear()
    }
  },
  off (channel, listener) {
    unregisterListener(channel, listener)
  },
  emit (channel, ...args) {
    emitToListeners(channel, ...args)
    return true
  }
}

const shell = {
  async openExternal (target) {
    return open(target)
  },
  async showItemInFolder (target) {
    return open(target)
  },
  async openPath (target) {
    return open(target)
  }
}

const clipboard = {
  writeText (text) {
    return writeText(text)
  },
  readText () {
    return readText()
  }
}

const webFrame = {
  setZoomFactor () {
    console.warn('[webFrame] setZoomFactor is not yet implemented for Tauri runtime.')
  }
}

export {
  ipcRenderer,
  shell,
  clipboard,
  webFrame
}
