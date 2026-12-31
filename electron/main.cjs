const { app, BrowserWindow, protocol, net, ipcMain } = require('electron')
const path = require('path')
const fs = require('fs')
const { pathToFileURL } = require('url')

/* Taraz desktop — serves the web build over app:// and self-updates from GitHub releases */
// Register app:// as a standard/secure scheme so ES modules & fetch work (otherwise blank page)
protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true } },
])
const REPO = 'Cipher-X-Coding/IM-Accounting'
const ASSET_NAME = 'taraz-web.zip'

const UPD_DIR = () => path.join(app.getPath('userData'), 'webapp')
const VER_FILE = () => path.join(app.getPath('userData'), 'webapp-version.txt')

function storedTag() {
  try { return fs.readFileSync(VER_FILE(), 'utf8').trim() } catch { return '' }
}

function webRoot() {
  const upd = UPD_DIR()
  if (fs.existsSync(path.join(upd, 'index.html'))) return upd
  return path.join(__dirname, '..', 'dist')
}

function createWindow() {
  const iconPath = path.join(__dirname, '..', 'build', 'icon.ico')
  const win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 420,
    minHeight: 600,
    title: 'تراز — حسابداری',
    backgroundColor: '#F6F7F5',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })
  // Debug log (helps diagnose blank-screen issues): %APPDATA%\Taraz\taraz-debug.log
  const logFile = path.join(app.getPath('userData'), 'taraz-debug.log')
  const dbg = (s) => { try { fs.appendFileSync(logFile, new Date().toISOString() + ' ' + s + '\n') } catch {} }
  win.webContents.on('console-message', (_e, level, message) => dbg('[console ' + level + '] ' + message))
  win.webContents.on('did-fail-load', (_e, code, desc, url) => dbg('did-fail-load ' + code + ' ' + desc + ' ' + url))
  win.webContents.on('did-finish-load', () => dbg('did-finish-load OK'))
  if (process.env.TARAZ_DEBUG === '1') win.webContents.openDevTools({ mode: 'detach' })
  win.loadURL('app://taraz/')
  return win
}

app.whenReady().then(() => {
  protocol.handle('app', async (request) => {
    try {
      const url = new URL(request.url)
      let p = decodeURIComponent(url.pathname)
      if (!p || p === '/') p = '/index.html'
      const root = webRoot()
      let file = path.normalize(path.join(root, p))
      if (!file.startsWith(path.normalize(root))) return new Response('Forbidden', { status: 403 })
      if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
        if (!path.extname(p)) file = path.join(root, 'index.html')
        else return new Response('Not Found', { status: 404 })
      }
      return net.fetch(pathToFileURL(file).href)
    } catch (e) {
      return new Response('Error: ' + e.message, { status: 500 })
    }
  })

  ipcMain.handle('app:version', () => storedTag() || 'داخلی (نسخه نصب‌شده)')

  ipcMain.handle('app:update', async (event) => {
    const send = (s) => { try { event.sender.send('update:status', s) } catch {} }
    try {
      send('در حال بررسی آخرین نسخه در گیت‌هاب…')
      const res = await net.fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
        headers: { 'User-Agent': 'Taraz-Updater', 'Accept': 'application/vnd.github+json' },
      })
      if (!res.ok) throw new Error('ارتباط با گیت‌هاب برقرار نشد (کد ' + res.status + ')')
      const rel = await res.json()
      const asset = (rel.assets || []).find((a) => a.name === ASSET_NAME)
      if (!asset) throw new Error('فایل به‌روزرسانی در آخرین انتشار یافت نشد')
      const tag = rel.tag_name || ''
      const installed = fs.existsSync(path.join(UPD_DIR(), 'index.html'))
      if (installed && storedTag() === tag && tag) {
        return { ok: true, upToDate: true, tag }
      }
      send('نسخه جدید یافت شد (' + tag + ') — در حال دانلود…')
      const dl = await net.fetch(asset.browser_download_url)
      if (!dl.ok) throw new Error('دانلود به‌روزرسانی ناموفق بود (کد ' + dl.status + ')')
      const buf = Buffer.from(await dl.arrayBuffer())
      send('در حال نصب به‌روزرسانی…')
      const AdmZip = require('adm-zip')
      const zip = new AdmZip(buf)
      const dest = UPD_DIR()
      fs.mkdirSync(dest, { recursive: true })
      zip.extractAllTo(dest, true)
      // Normalize: ensure index.html sits at the root of the webapp folder
      if (!fs.existsSync(path.join(dest, 'index.html'))) {
        const inner = fs.readdirSync(dest, { withFileTypes: true })
          .filter((d) => d.isDirectory())
          .map((d) => path.join(dest, d.name))
          .find((d) => fs.existsSync(path.join(d, 'index.html')))
        if (inner) {
          for (const name of fs.readdirSync(inner)) {
            fs.rmSync(path.join(dest, name), { recursive: true, force: true })
            fs.renameSync(path.join(inner, name), path.join(dest, name))
          }
          fs.rmdirSync(inner)
        }
      }
      if (!fs.existsSync(path.join(dest, 'index.html'))) throw new Error('ساختار فایل به‌روزرسانی معتبر نیست')
      fs.writeFileSync(VER_FILE(), tag)
      send('به‌روزرسانی نصب شد؛ برنامه در حال راه‌اندازی مجدد…')
      setTimeout(() => { app.relaunch(); app.exit(0) }, 900)
      return { ok: true, tag }
    } catch (err) {
      send('خطا در به‌روزرسانی: ' + err.message)
      return { ok: false, error: err.message }
    }
  })

  createWindow()
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow() })
})

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit() })
