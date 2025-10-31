const noop = () => {}

const transports = {
  console: {
    level: 'info'
  },
  file: {
    level: 'info',
    resolvePath: noop,
    sync: false
  },
  mainConsole: null
}

const logger = {
  error: (...args) => console.error('[tauri-log]', ...args),
  warn: (...args) => console.warn('[tauri-log]', ...args),
  info: (...args) => console.info('[tauri-log]', ...args),
  debug: (...args) => console.debug('[tauri-log]', ...args),
  transports
}

export default logger
