#!/usr/bin/env node
import repl from 'node:repl'

import { ansiToHtml } from '../src/index.mjs'

const nativeLog = console.log.bind(console)

/**
 * 打印输入文本的 HTML 视图。
 * @param {string} input 要展示的终端文本。
 * @returns {void} 无返回值。
 */
function display(input) {
	nativeLog('\x1b[1;36m━━ HTML ━━\x1b[0m')
	nativeLog(ansiToHtml(input))
}

nativeLog('\x1b[1mansi2html REPL\x1b[0m')
nativeLog('输入字符串会展示 HTML。')
nativeLog('退出：.exit 或 Ctrl+D。\n')

const r = repl.start({
	prompt: 'ansi2html> ',
	/**
	 * 隐藏默认 writer 输出，避免重复展示。
	 * @returns {string} 固定提示文本。
	 */
	writer: () => '\x1b[2m(see blocks above)\x1b[0m'
})

/**
 * 重写 REPL eval：优先按 JS 表达式求值，失败则按原始文本处理。
 * @param {string} cmd REPL 输入命令。
 * @param {unknown} context REPL 上下文对象。
 * @param {string} filename REPL 伪文件名。
 * @param {(err: Error | null, result?: unknown) => void} callback REPL 完成回调。
 * @returns {void} 通过 callback 返回结果。
 */
r.eval = (cmd, context, filename, callback) => {
	const source = cmd.trim()
	if (!source) return callback(null)
	try {
		// 优先当作 JS 表达式，便于输入 "\x1b[31mred\x1b[0m" 这类字符串字面量
		const value = (0, eval)(source)
		const text = typeof value === 'string' ? value : String(value)
		display(text)
		callback(null)
	}
	catch {
		// 若不是合法 JS 表达式，则把原输入当作普通文本
		const text = cmd.replace(/\n$/, '')
		display(text)
		callback(null)
	}
}
/**
 * 将输入转换为 HTML。
 * @param {unknown} text 原始输入。
 * @returns {string} HTML 字符串。
 */
r.context.convert = (text) => ansiToHtml(String(text))
