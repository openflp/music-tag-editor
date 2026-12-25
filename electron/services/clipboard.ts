import { execFile } from 'node:child_process'
import { clipboard } from 'electron'

let chain: Promise<void> = Promise.resolve()

// Список путей передаётся через stdin: в аргументах он упирался бы в предел командной строки.
function runWithInput(command: string, args: string[], input: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = execFile(
      command,
      args,
      { windowsHide: true },
      (error, _stdout, stderr) => {
        if (error) reject(new Error(String(stderr || error.message).trim() || 'Не удалось скопировать файл'))
        else resolve()
      }
    )
    child.stdin?.on('error', () => undefined) // причину сообщит колбэк execFile
    child.stdin?.end(input)
  })
}

const WINDOWS_SCRIPT = `
$raw = [Console]::In.ReadToEnd()
$paths = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String($raw)) | ConvertFrom-Json
Add-Type -AssemblyName System.Windows.Forms
$list = New-Object System.Collections.Specialized.StringCollection
foreach ($path in @($paths)) { [void]$list.Add([string]$path) }
[System.Windows.Forms.Clipboard]::SetFileDropList($list)
`

// JavaScript for Automation: кладёт в буфер сами файлы, их можно вставить в Finder.
const MAC_SCRIPT = `
ObjC.import('AppKit')
const data = $.NSFileHandle.fileHandleWithStandardInput.readDataToEndOfFile
const paths = JSON.parse($.NSString.alloc.initWithDataEncoding(data, $.NSUTF8StringEncoding).js)
const board = $.NSPasteboard.generalPasteboard
board.clearContents
if (!board.writeObjects($(paths.map((path) => $.NSURL.fileURLWithPath(path))))) throw new Error('pasteboard')
`

function enqueue(job: () => Promise<void>): Promise<void> {
  const next = chain.then(job, job)
  chain = next.then(
    () => undefined,
    () => undefined
  )
  return next
}

export function copyPlainText(text: string): Promise<void> {
  return enqueue(() => clipboard.writeText(text))
}

export function copyFileList(files: string[]): Promise<void> {
  return enqueue(async () => {
    if (!files.length) throw new Error('Не удалось скопировать файл')
    if (process.platform === 'darwin') {
      await runWithInput('osascript', ['-l', 'JavaScript', '-e', MAC_SCRIPT], JSON.stringify(files))
      return
    }
    if (process.platform !== 'win32') {
      await clipboard.writeText(files.join('\n'))
      return
    }
    const payload = Buffer.from(JSON.stringify(files), 'utf8').toString('base64')
    await runWithInput('powershell.exe', ['-NoProfile', '-STA', '-NonInteractive', '-Command', WINDOWS_SCRIPT], payload)
  })
}
