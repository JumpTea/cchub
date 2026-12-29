import type { D1Database, KVNamespace, R2Bucket } from '@cloudflare/workers-types'
import type { Context } from 'hono'
import type { ImageType, Submission, User } from '../shared'
export type { Activity, AdminOverview, AuthInfo, Contributors, Forecast, HubStatus, SubmissionList } from '../shared'

export interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> }
  DB: D1Database
  VAULT?: R2Bucket
  VAULT_KV?: KVNamespace
  TARGET_REPO: string
  TARGET_USER: string
  SIDE_REPO: string
  UNLOCK_THRESHOLD: string
  PROJECT_REPO: string
  GITHUB_OAUTH_CLIENT_ID?: string
  GITHUB_OAUTH_CLIENT_SECRET?: string
  SESSION_SECRET?: string
  ADMIN_GITHUB_LOGINS?: string
  GITHUB_API_TOKEN?: string
  DEV_MOCK_AUTH?: string
}
export type ApiEnv = { Bindings: Env }
export type ApiContext = Context<ApiEnv>
export type Defer = (job: Promise<unknown>) => void
export type UserRow = Omit<User, 'isAdmin'>
export type SubmissionRow = Omit<Submission, 'locked' | 'image_url' | 'can_delete' | 'liked_by_me'> & {
  user_github_id: string
  r2_key: string
  mime_type: ImageType
  size_bytes: number
  status: 'active' | 'hidden'
}

export interface StateRow {
  value: string
  updated_at: string
}
