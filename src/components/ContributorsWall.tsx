import { useState } from 'react'
import { ArrowUpRight, GitCommitHorizontal, GitPullRequest } from 'lucide-react'
import { number, repoUrl, useFeed } from '../lib'
import type { Contributors } from '../shared'
import { Avatar, GitHub, Pages, SectionTitle } from './UI'

const PAGE_SIZE = 12

export function ContributorsWall({ project }: { project: string }) {
  const { data } = useFeed<Contributors>('/contributors', 300_000)
  const link = data?.repoUrl ?? repoUrl(project)
  const [selected, select] = useState(0)
  const people = data?.contributors ?? []
  const pages = Math.max(1, Math.ceil(people.length / PAGE_SIZE))
  const page = Math.min(selected, pages - 1)
  return <section className="block-section" id="contributors">
    <SectionTitle title="开源贡献者墙" label="CONTRIBUTORS" />
    <div className="panel contributors">
      <div className="contributor-lead">
        <p>本项目完全开源 — 提交 PR 参与 cchub 建设的开发者将实时登上此处贡献者墙</p>
        <a className="secondary" href={link} target="_blank" rel="noreferrer"><GitHub size={17} /> {project} <ArrowUpRight size={15} /></a>
      </div>
      {data?.live ? <>
        <ul className="people">
          {people.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map(person => <li key={person.login}>
            <a href={person.html_url} target="_blank" rel="noreferrer">
              <span className="avatar-ring"><Avatar size={62} src={person.avatar_url} name={person.login} /></span>
              <b>{'@' + person.login}</b>
              <span className="commit-badge mono"><GitCommitHorizontal size={14} />{number(person.contributions)} {person.contributions === 1 ? 'commit' : 'commits'}</span>
            </a>
          </li>)}
        </ul>
        <Pages page={page} pages={pages} label="贡献者分页" setPage={next => {
          select(next)
          document.getElementById('contributors')?.scrollIntoView({ block: 'start' })
        }} />
      </> : <a className="first-pr" href={link} target="_blank" rel="noreferrer">
        <span className="avatar-ring"><GitPullRequest size={27} /></span>
        <b>首个 PR 虚位以待</b><ArrowUpRight size={17} />
      </a>}
    </div>
  </section>
}
