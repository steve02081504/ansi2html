const OSC8_REGEX = /\u001B]8;;([^\u0007\u001B]*)(?:\u0007|\u001B\\)([\S\s]*?)\u001B]8;;(?:\u0007|\u001B\\)/g
const OSC8_C1_REGEX = /\u009D8;;([^\u0007\u001B]*)(?:\u0007|\u001B\\)([\S\s]*?)\u009D8;;(?:\u0007|\u001B\\)/g
const SGR_REGEX = /\x1b\[([\d;]*)m/g

const ANSI_16_COLORS = [
	'0,0,0',
	'187,0,0',
	'0,187,0',
	'187,187,0',
	'0,0,187',
	'187,0,187',
	'0,187,187',
	'255,255,255',
	'85,85,85',
	'255,85,85',
	'85,255,85',
	'255,255,85',
	'85,85,255',
	'255,85,255',
	'85,255,255',
	'255,255,255'
]

const HTML_ESCAPES = {
	'&': '&amp;',
	'"': '&quot;',
	'<': '&lt;',
	'>': '&gt;'
}

/**
 * 转义 HTML 特殊字符。
 * @param {unknown} str 待转义的输入。
 * @returns {string} 转义后的 HTML 安全文本。
 */
function escapeHtml(str) {
	return String(str).replace(/["&<>]/g, (ch) => HTML_ESCAPES[ch] ?? ch)
}

/**
 * 将 ANSI 256 色索引转换为 `r,g,b`。
 * @param {number} n ANSI 颜色索引。
 * @returns {string} RGB 字符串。
 */
function ansi256ToRgb(n) {
	if (n < 16) return ANSI_16_COLORS[n]
	if (n >= 232) {
		const gray = 8 + (n - 232) * 10
		return `${gray},${gray},${gray}`
	}
	const i = n - 16
	const r = Math.floor(i / 36)
	const g = Math.floor((i % 36) / 6)
	const b = i % 6
	const level = [0, 95, 135, 175, 215, 255]
	return `${level[r]},${level[g]},${level[b]}`
}

/**
 * 应用 SGR 样式码到状态对象。
 * @param {{bold: boolean, italic: boolean, underline: boolean, strike: boolean, fg: string, bg: string}} state 当前样式状态。
 * @param {number[]} codes SGR 参数数组。
 * @returns {void} 仅修改 `state`，无返回值。
 */
function applySgrCodes(state, codes) {
	const seq = codes.length ? codes : [0]
	for (let i = 0; i < seq.length; i += 1) {
		const c = seq[i]
		if (c === 0) {
			state.bold = false
			state.italic = false
			state.underline = false
			state.strike = false
			state.fg = ''
			state.bg = ''
		}
		else if (c === 1) state.bold = true
		else if (c === 3) state.italic = true
		else if (c === 4) state.underline = true
		else if (c === 9) state.strike = true
		else if (c === 22) state.bold = false
		else if (c === 23) state.italic = false
		else if (c === 24) state.underline = false
		else if (c === 29) state.strike = false
		else if (c >= 30 && c <= 37) state.fg = `rgb(${ANSI_16_COLORS[c - 30]})`
		else if (c >= 90 && c <= 97) state.fg = `rgb(${ANSI_16_COLORS[8 + c - 90]})`
		else if (c === 39) state.fg = ''
		else if (c >= 40 && c <= 47) state.bg = `rgb(${ANSI_16_COLORS[c - 40]})`
		else if (c >= 100 && c <= 107) state.bg = `rgb(${ANSI_16_COLORS[8 + c - 100]})`
		else if (c === 49) state.bg = ''
		else if ((c === 38 || c === 48) && i + 1 < seq.length) {
			const isFg = c === 38
			const mode = seq[i + 1]
			i += 1
			if (mode === 5 && i + 1 < seq.length) {
				const n = seq[i + 1]
				i += 1
				if (n >= 0 && n <= 255)
					if (isFg) state.fg = `rgb(${ansi256ToRgb(n)})`
					else state.bg = `rgb(${ansi256ToRgb(n)})`

			}
			else if (mode === 2 && i + 3 < seq.length) {
				const r = seq[i + 1]
				const g = seq[i + 2]
				const b = seq[i + 3]
				i += 3
				if ([r, g, b].every((v) => v >= 0 && v <= 255))
					if (isFg) state.fg = `rgb(${r},${g},${b})`
					else state.bg = `rgb(${r},${g},${b})`

			}
		}
	}
}

/**
 * 将内部状态映射为 CSS 样式对象。
 * @param {{bold: boolean, italic: boolean, underline: boolean, strike: boolean, fg: string, bg: string}} state 当前样式状态。
 * @returns {Record<string, string>} 规范化样式对象。
 */
function stateToStyleObject(state) {
	const style = {}
	if (state.bold) style['font-weight'] = 'bold'
	if (state.italic) style['font-style'] = 'italic'
	if (state.underline || state.strike) {
		let deco = ''
		if (state.underline) deco += ' underline'
		if (state.strike) deco += ' line-through'
		style['text-decoration'] = deco.trim()
	}
	if (state.fg) style.color = state.fg
	if (state.bg) style['background-color'] = state.bg
	return style
}

/**
 * 将样式对象序列化为稳定顺序的内联 CSS。
 * @param {Record<string, string>} style 样式对象。
 * @returns {string} CSS 字符串。
 */
function styleObjectToString(style) {
	const order = ['font-weight', 'font-style', 'text-decoration', 'color', 'background-color']
	const parts = []
	for (const key of order)
		if (style[key]) parts.push(`${key}:${style[key]}`)

	return parts.join(';')
}

/**
 * 判断样式 a 是否是样式 b 的子集。
 * @param {Record<string, string>} a 候选子集。
 * @param {Record<string, string>} b 候选超集。
 * @returns {boolean} 子集关系是否成立。
 */
function isStyleSubset(a, b) {
	for (const key of Object.keys(a))
		if (b[key] !== a[key]) return false

	return true
}

/**
 * 计算 `next` 相对 `base` 的样式增量。
 * @param {Record<string, string>} base 基准样式。
 * @param {Record<string, string>} next 目标样式。
 * @returns {Record<string, string>} 差异样式对象。
 */
function styleDiff(base, next) {
	const diff = {}
	for (const key of Object.keys(next))
		if (base[key] !== next[key]) diff[key] = next[key]

	return diff
}

/**
 * 将纯文本转为 HTML 并保留空白与换行。
 * @param {string} text 原始文本。
 * @returns {string} HTML 片段。
 */
function textToHtml(text) {
	const escaped = escapeHtml(text)
	return escaped
		.replaceAll('\t', '&nbsp;&nbsp;&nbsp;&nbsp;')
		.replaceAll(' ', '&nbsp;')
		.replaceAll('\n', '<br/>')
}

/**
 * 将 ANSI 文本转换为 HTML。
 * @param {string} text 原始 ANSI 文本。
 * @returns {string} HTML 片段。
 */
function ansiTextToHtml(text) {
	const src = String(text || '')
		.replace(/\u001B][^\u0007\u001B]*(?:\u0007|\u001B\\)/g, '')
		.replace(/\u009D[^\u0007\u001B]*(?:\u0007|\u001B\\)/g, '')
		.replace(/\x1b\[[\x30-\x3f]*[\x20-\x2f]*[A-LN-Za-ln-z]/g, '')
		.replace(/\x1b[\x40-\x5a\x5c-\x5f]/g, '')

	const state = { bold: false, italic: false, underline: false, strike: false, fg: '', bg: '' }
	let html = ''
	let lastIndex = 0
	const styleStack = []
	let currentStyle = {}

	/**
	 * 切换到目标样式并最小化 span 结构变化。
	 * @param {Record<string, string>} nextStyle 目标完整样式。
	 * @returns {void} 无返回值。
	 */
	const ensureStyle = (nextStyle) => {
		const current = styleStack.length ? styleStack[styleStack.length - 1] : {}
		if (isStyleSubset(nextStyle, current) && isStyleSubset(current, nextStyle)) return
		let targetDepth = 0
		for (let i = styleStack.length; i >= 0; i -= 1) {
			const candidate = i === 0 ? {} : styleStack[i - 1]
			if (isStyleSubset(candidate, nextStyle)) {
				targetDepth = i
				break
			}
		}
		while (styleStack.length > targetDepth) {
			html += '</span>'
			styleStack.pop()
		}
		const base = styleStack.length ? styleStack[styleStack.length - 1] : {}
		if (!isStyleSubset(nextStyle, base) || !isStyleSubset(base, nextStyle)) {
			const delta = styleDiff(base, nextStyle)
			const styleText = styleObjectToString(delta)
			if (styleText) {
				html += `<span style="${escapeHtml(styleText)}">`
				styleStack.push(nextStyle)
			}
		}
	}

	for (const m of src.matchAll(SGR_REGEX)) {
		const start = m.index ?? 0
		if (start > lastIndex) {
			ensureStyle(currentStyle)
			html += textToHtml(src.slice(lastIndex, start))
		}
		const codeText = String(m[1] ?? '')
		const codes = codeText.length
			? codeText.split(';').map((n) => Number.parseInt(n || '0', 10)).filter(Number.isFinite)
			: [0]
		applySgrCodes(state, codes)
		currentStyle = stateToStyleObject(state)
		lastIndex = start + m[0].length
	}

	if (lastIndex < src.length) {
		ensureStyle(currentStyle)
		html += textToHtml(src.slice(lastIndex))
	}

	while (styleStack.length) {
		html += '</span>'
		styleStack.pop()
	}
	return html
}

/**
 * 剥离 OSC 标题控制序列。
 * @param {unknown} text 原始文本。
 * @returns {string} 清洗后的文本。
 */
function stripOscTitleSequences(text) {
	return String(text || '')
		.replace(/\u001B][02];[\S\s]*?(?:\u0007|\u001B\\)/g, '')
		.replace(/\u009D[02];[\S\s]*?(?:\u0007|\u001B\\)/g, '')
}

/**
 * ANSI 文本到 HTML 的唯一公开入口。
 * @param {unknown} text 原始 ANSI 文本。
 * @returns {string} HTML 字符串。
 */
export function ansiToHtml(text) {
	const cleaned = stripOscTitleSequences(text).replace(/\r\n?/g, '\n')
	const parts = []
	const re = new RegExp(`${OSC8_REGEX.source}|${OSC8_C1_REGEX.source}`, 'g')
	let lastIndex = 0
	for (const match of cleaned.matchAll(re)) {
		const start = match.index ?? 0
		if (start > lastIndex)
			parts.push(ansiTextToHtml(cleaned.slice(lastIndex, start)))

		const href = String(match[1] ?? match[3] ?? '')
		const label = String(match[2] ?? match[4] ?? '')
		if (href)
			parts.push(`<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer" style="color:inherit">${ansiTextToHtml(label)}</a>`)

		else
			parts.push(ansiTextToHtml(label))

		lastIndex = start + match[0].length
	}
	if (lastIndex < cleaned.length)
		parts.push(ansiTextToHtml(cleaned.slice(lastIndex)))

	return parts.join('')
}
