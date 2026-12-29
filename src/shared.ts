export const STYLE_TAGS = ['水手服', '女仆装', '哥特萝莉', '旗袍', 'JK制服', '抽象整活'] as const
export type StyleTag = typeof STYLE_TAGS[number]
export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'] as const
export type ImageType = typeof IMAGE_TYPES[number]
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024
export const MAX_SUBMISSIONS = 3
export const CREATED_AT = '2026-10-25T08:09:52Z'
export const BASELINE_AT = '2026-12-29T00:00:00Z'
export const TARGET_AVATAR = 'https://avatars.githubusercontent.com/u/268149062?v=4'
export const BASELINE_STARS = { target: 84205, side: 9929 }
export type Source = 'live' | 'cache' | 'fallback'
export type BreachLevel = 'normal' | 'cracking' | 'critical' | 'overdrive' | 'unlocked'

export interface User {
  github_id: string
  login: string
  name: string | null
  avatar_url: string | null
  isAdmin: boolean
}

export interface AuthInfo {
  user: User | null
  devMockEnabled: boolean
}

export interface Snapshot {
  stars: number
  recorded_at: string
}

export interface Estimate {
  status: 'warming_up' | 'tracking' | 'stalled' | 'reached'
  starsPerDay: number | null
  eta: string | null
  message: string
}

export interface Forecast {
  progressPct: number
  remaining: number
  breachLevel: BreachLevel
  sprint: Estimate
  steady: Estimate
  trajectory: Snapshot[]
  commentary: string
}

export interface StarReading {
  stars: number
  source: Source
  updated_at: string
}

export interface HubStatus extends StarReading {
  threshold: number
  unlocked: boolean
  unlocked_at: string | null
  breachLevel: BreachLevel
  forecast: Forecast
  side: StarReading & { target: number; progressPct: number }
  counters: { avatar_pokes: number; pressure_hits: number }
  submissionCount: number
  projectRepo: string
  targetRepo: string
  sideRepo: string
}

export interface Activity {
  status: '正在爆肝写代码' | '刚推完代码' | '疑似摸鱼中' | '深夜修仙'
  lastRepo: string | null
  lastAction: string | null
  elapsedText: string
  lastEventAt: string | null
  profileUrl: string
  avatarUrl: string
  source: Source
}

export interface Contributor {
  login: string
  avatar_url: string
  html_url: string
  contributions: number
}
export interface Contributors {
  repo: string
  repoUrl: string
  live: boolean
  contributors: Contributor[]
  message?: string
}

export interface AuthorPost {
  id: string
  user_login: string
  user_avatar: string | null
  created_at: string
  can_delete: boolean
}

export interface Flag extends AuthorPost {
  content: string
}

export interface Submission extends AuthorPost {
  codename: string
  caption: string
  style_tag: StyleTag
  likes_count: number
  liked_by_me: boolean
  locked: boolean
  image_url: string | null
}
export interface SubmissionList {
  submissions: Submission[]
  unlocked: boolean
  preview: boolean
  mine: number
  total: number
}

export interface FlagList {
  flags: Flag[]
  total: number
}

export interface AdminOverview {
  submissions: (Omit<Submission, 'image_url' | 'locked' | 'can_delete' | 'liked_by_me'> & {
    status: 'active' | 'hidden'
  })[]
  stats: { active: number; hidden: number; users: number; flags: number }
}

export interface LikeResult {
  likes_count: number
  liked_by_me: boolean
}
