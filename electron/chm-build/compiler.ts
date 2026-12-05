import { spawn } from 'node:child_process'

import {
  formatCompilerProjectArg,
  resolveCompilerWorkingDir,
  type ChmCompilerPathProfile,
} from './hhp-generator'
import { resolveChmCompiler, type ResolvedCompiler } from '../compiler-resolve'

export {
  getCompilerStatus,
  resolveChmCompiler,
  resolveChmCompilerForBuild,
  HTML_HELP_WORKSHOP_DOWNLOAD_URL,
  HTML_HELP_WORKSHOP_DOWNLOAD_URL_BACKUP,
  HTML_HELP_WORKSHOP_DOWNLOAD_URLS,
} from '../compiler-resolve'
export type { CompilerStatus, ResolvedCompiler } from '../compiler-resolve'

export interface RunChmCompilerOptions {
  /** 编译器每输出一行就回调一次（不等待进程退出）。 */
  onLine?: (line: string) => void
}

export function runChmCompiler(
  hhpPath: string,
  profile: ChmCompilerPathProfile,
  customCompilerPath: string | null,
  compilerOverride?: ResolvedCompiler | null,
  options: RunChmCompilerOptions = {},
): Promise<{ code: number; stdout: string; stderr: string }> {
  const compiler = compilerOverride ?? resolveChmCompiler(customCompilerPath)
  if (!compiler) {
    return Promise.resolve({
      code: 127,
      stdout: '',
      stderr: 'COMPILER_NOT_FOUND',
    })
  }

  const cwd = resolveCompilerWorkingDir(profile)
  const onLine = options.onLine

  return new Promise((resolve) => {
    const hhpArg = formatCompilerProjectArg(profile, hhpPath)
    const args = [...compiler.args, hhpArg]
    const child = spawn(compiler.cmd, args, {
      cwd,
      windowsHide: true,
    })
    let stdout = ''
    let stderr = ''
    let stdoutRest = ''
    let stderrRest = ''

    /** 把流式输出按行切分后逐行回调，保留未收尾的半行。 */
    const consume = (
      chunk: string,
      rest: string,
      onRest: (next: string) => void,
    ): void => {
      const parts = (rest + chunk).split(/\r?\n/)
      onRest(parts.pop() ?? '')
      for (const line of parts) {
        onLine?.(line)
      }
    }

    child.stdout?.setEncoding('utf8')
    child.stdout?.on('data', (d: string) => {
      stdout += d
      consume(d, stdoutRest, (next) => {
        stdoutRest = next
      })
    })
    child.stderr?.setEncoding('utf8')
    child.stderr?.on('data', (d: string) => {
      stderr += d
      consume(d, stderrRest, (next) => {
        stderrRest = next
      })
    })
    const flushRest = () => {
      if (stdoutRest.trim()) {
        onLine?.(stdoutRest)
      }
      if (stderrRest.trim()) {
        onLine?.(stderrRest)
      }
      stdoutRest = ''
      stderrRest = ''
    }
    child.on('error', (err) => {
      flushRest()
      resolve({ code: 1, stdout, stderr: `${stderr}\n${err.message}` })
    })
    child.on('close', (code) => {
      flushRest()
      resolve({ code: code ?? 1, stdout, stderr })
    })
  })
}
