import assert from 'node:assert/strict'
import { isUtf8 } from 'node:buffer'
import { execFileSync } from 'node:child_process'
import test from 'node:test'

const allowed = new Set([
  '.editorconfig',
  '.gitattributes',
  '.githooks/commit-msg',
  '.github/pull_request_template.md',
  '.github/workflows/ci.yml',
  '.gitignore',
  'AGENTS.md',
  'CONTRIBUTING.md',
  'README.md',
  'scripts/commit-message.mjs',
  'tests/commit-message.test.mjs',
  'tests/public-files.test.mjs',
])

function checkEntry(path, mode) {
  assert.ok(allowed.has(path), '未列入公开文件清单：' + path)
  assert.equal(mode, path === '.githooks/commit-msg' ? '100755' : '100644', '文件类型或权限不符合要求：' + path)
}

function checkContent(path, bytes) {
  assert.ok(isUtf8(bytes) && !bytes.includes(0), '仅允许 UTF-8 文本：' + path)
  const credential = /(?:gh[pousr]_|github_pat_|npm_)[A-Za-z0-9_]{30,}|-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----/
  assert.ok(!credential.test(bytes.toString('utf8')), '检测到疑似凭据：' + path)
}

test('Git 索引仅包含已批准的公开文本文件', () => {
  const index = execFileSync('git', ['ls-files', '--stage', '-z'], { encoding: 'utf8' })
  const files = new Set()
  for (const entry of index.split('\0').filter(Boolean)) {
    const match = /^(\d+) ([a-f0-9]+) 0\t(.+)$/u.exec(entry)
    assert.ok(match, 'Git 索引条目无效')
    const [, mode, oid, path] = match
    checkEntry(path, mode)
    checkContent(path, execFileSync('git', ['cat-file', 'blob', oid]))
    files.add(path)
  }
  assert.deepEqual(files, allowed)
})

test('拒绝未登记的工作流、附件、链接和子模块', () => {
  for (const path of ['.github/workflows/extra.yml', '.github/config.json', 'setup.exe']) {
    assert.throws(() => checkEntry(path, '100644'))
  }
  for (const mode of ['120000', '160000']) assert.throws(() => checkEntry('README.md', mode))
})

test('拒绝以文档名提交的二进制或凭据', () => {
  for (const bytes of [Buffer.from([0]), Buffer.from([255]), Buffer.from('ghp_' + 'x'.repeat(36))]) {
    assert.throws(() => checkContent('README.md', bytes))
  }
})
