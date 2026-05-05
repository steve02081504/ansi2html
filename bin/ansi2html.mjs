#!/usr/bin/env node
import { Buffer } from 'node:buffer'
import process from 'node:process'

import { ansiToHtml } from '../src/index.mjs'

/**
 * 读取标准输入文本（TTY 时返回空串）。
 * @returns {Promise<string>} 读取到的 UTF-8 文本。
 */
async function readStdin() {
	if (process.stdin.isTTY) return ''
	const chunks = []
	for await (const chunk of process.stdin) chunks.push(chunk)
	return Buffer.concat(chunks).toString('utf8')
}

/**
 * CLI 入口：读取 argv/stdin 后输出 HTML。
 * @returns {Promise<void>} 执行完成后结束。
 */
async function main() {
	const args = process.argv.slice(2)
	const textFromArgv = args.join(' ')
	const textFromStdin = await readStdin()
	const input = textFromArgv || textFromStdin

	process.stdout.write(ansiToHtml(input))
}

main().catch((err) => {
	process.stderr.write(`${err?.stack || String(err)}\n`)
	process.exitCode = 1
})
