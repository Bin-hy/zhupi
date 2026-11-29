#!/usr/bin/env node
import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const START = '<!-- contributors:start -->'
const END = '<!-- contributors:end -->'
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const repo = process.env.GITHUB_REPOSITORY || 'Bin-hy/zhupi'
const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN

if (!token) {
  throw new Error('缺少 GITHUB_TOKEN（本地可执行 GITHUB_TOKEN=$(gh auth token) node scripts/update-contributors.mjs）')
}

const [owner, name] = repo.split('/')

async function fetchContributors() {
  const all = []
  for (let page = 1; page <= 10; page += 1) {
    const res = await fetch(
      `https://api.github.com/repos/${owner}/${name}/contributors?per_page=100&page=${page}`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
        },
      },
    )
    if (!res.ok) throw new Error(`GitHub API ${res.status}: ${await res.text()}`)
    const batch = await res.json()
    all.push(...batch)
    if (batch.length < 100) break
  }
  return all
    .filter((item) => item.type === 'User' && item.login && !item.login.endsWith('[bot]'))
    .sort((a, b) => b.contributions - a.contributions || a.login.localeCompare(b.login))
}

function render(list) {
  if (list.length === 0) return '<p>暂无贡献者数据。</p>'
  const avatars = list
    .map(
      (item) =>
        `<a href="${item.html_url}" title="${item.login}"><img src="https://github.com/${item.login}.png?size=96" width="48" height="48" alt="${item.login}"></a>`,
    )
    .join('\n')
  return `<p align="center">\n${avatars}\n</p>`
}

async function updateFile(file, body) {
  const path = join(root, file)
  const content = await readFile(path, 'utf8')
  const start = content.indexOf(START)
  const end = content.indexOf(END)
  if (start === -1 || end === -1 || end < start) {
    throw new Error(`${file} 缺少 ${START} / ${END} 标记`)
  }
  const next = `${content.slice(0, start + START.length)}\n${body}\n${content.slice(end)}`
  if (next === content) return false
  await writeFile(path, next)
  return true
}

const contributors = await fetchContributors()
const body = render(contributors)
const changed = []
for (const file of ['README.md', 'CONTRIBUTORS.md']) {
  if (await updateFile(file, body)) changed.push(file)
}
console.log(`贡献者 ${contributors.length} 位：${contributors.map((item) => item.login).join(', ')}`)
console.log(changed.length ? `已更新：${changed.join(', ')}` : '头像墙无变化')
