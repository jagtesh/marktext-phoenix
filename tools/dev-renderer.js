'use strict'

process.env.NODE_ENV = process.env.NODE_ENV || 'development'
process.env.MARKTEXT_RUNTIME = process.env.MARKTEXT_RUNTIME || 'tauri'

const chalk = require('chalk')
const path = require('path')
const webpack = require('webpack')
const HtmlWebpackPlugin = require('html-webpack-plugin')
const WebpackDevServer = require('webpack-dev-server')
const webpackHotMiddleware = require('webpack-hot-middleware')

const rendererConfig = require('../.electron-vue/webpack.renderer.config')

let hotMiddleware

function logStats (proc, data) {
  let log = ''

  log += chalk.yellow.bold(`┏ ${proc} Process ${new Array((19 - proc.length) + 1).join('-')}`)
  log += '\n\n'

  if (typeof data === 'object') {
    data.toString({
      colors: true,
      chunks: false
    }).split(/\r?\n/).forEach(line => {
      log += '  ' + line + '\n'
    })
  } else {
    log += `  ${data}\n`
  }

  log += '\n' + chalk.yellow.bold(`┗ ${new Array(28 + 1).join('-')}`) + '\n'

  console.log(log)
}

async function startRenderer () {
  if (!Array.isArray(rendererConfig.entry.renderer)) {
    rendererConfig.entry.renderer = [rendererConfig.entry.renderer]
  }

  rendererConfig.entry.renderer = [
    path.join(__dirname, '../.electron-vue/dev-client')
  ].concat(rendererConfig.entry.renderer)

  const compiler = webpack(rendererConfig)

  hotMiddleware = webpackHotMiddleware(compiler, {
    log: false,
    heartbeat: 2500
  })

  compiler.hooks.compilation.tap('HtmlWebpackPluginAfterEmit', compilation => {
    HtmlWebpackPlugin.getHooks(compilation).afterEmit.tapAsync(
      'AfterPlugin',
      (data, cb) => {
        hotMiddleware.publish({ action: 'reload' })
        cb(null, data)
      }
    )
  })

  compiler.hooks.done.tap('AfterCompiler', stats => {
    logStats('Renderer', stats)
  })

  const server = new WebpackDevServer({
    host: '127.0.0.1',
    port: 9091,
    hot: true,
    liveReload: true,
    compress: true,
    static: [
      {
        directory: path.join(__dirname, '../node_modules/codemirror/mode'),
        publicPath: '/codemirror/mode',
        watch: false
      }
    ],
    onBeforeSetupMiddleware ({ app, middleware }) {
      app.use(hotMiddleware)
      middleware.waitUntilValid(() => {
        logStats('Renderer', chalk.green('ready'))
      })
    }
  }, compiler)

  await server.start()

  process.on('SIGINT', async () => {
    await server.stop()
    process.exit(0)
  })

  process.on('SIGTERM', async () => {
    await server.stop()
    process.exit(0)
  })
}

startRenderer().catch(err => {
  console.error(err)
  process.exit(1)
})
