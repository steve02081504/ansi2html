import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import test from 'node:test'

import { ansiToHtml } from '../src/index.mjs'

test('ansiToHtml should convert basic SGR color', () => {
	const src = '\x1b[31mred\x1b[0m'
	const html = ansiToHtml(src)
	assert.equal(html, '<span style="color:rgb(187,0,0)">red</span>')
})

test('ansiToHtml should preserve whitespace by default', () => {
	const html = ansiToHtml('a b\nc')
	assert.equal(html, 'a&nbsp;b<br/>c')
})

test('ansiToHtml should normalize CRLF and lone CR line endings', () => {
	assert.equal(ansiToHtml('alpha\r\nbeta\ngamma'), 'alpha<br/>beta<br/>gamma')
	assert.equal(ansiToHtml('alpha\rbeta'), 'alpha<br/>beta')
})

test('ansiToHtml should not emit a literal newline after <br/>', () => {
	assert.equal(ansiToHtml('a\nb'), 'a<br/>b')
	assert.ok(!ansiToHtml('a\nb').includes('\n'))
})

test('should render OSC8 hyperlinks as anchor tags', () => {
	const src = '\x1b]8;;https://example.com\x07\x1b[32mclick\x1b[0m\x1b]8;;\x07'
	const html = ansiToHtml(src)
	assert.equal(
		html,
		'<a href="https://example.com" target="_blank" rel="noopener noreferrer" style="color:inherit"><span style="color:rgb(0,187,0)">click</span></a>'
	)
})

test('cli should convert argv text to html', () => {
	const result = spawnSync(
		process.execPath,
		['./bin/ansi2html.mjs', '\x1b[31mred\x1b[0m'],
		{ cwd: process.cwd(), encoding: 'utf8' }
	)
	assert.equal(result.status, 0)
	assert.equal(result.stdout, '<span style="color:rgb(187,0,0)">red</span>')
})

