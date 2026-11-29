export type User = {
  id: number
  displayName: string
  avatarUrl: string
  isSuperadmin: boolean
}

export type Author = {
  id: number
  name: string
  avatarUrl: string
}

export type QuoteSelector = {
  type: string
  exact: string
  prefix: string
  suffix: string
}

export type AnchorType = 'text' | 'element'

export type CodeContext = {
  blockIndex: number
  language?: string
  lineStart?: number
  lineEnd?: number
  blockHash?: string
}

export type ElementSelector = {
  css: string
  tag: string
  fingerprint: string
  src?: string
  alt?: string
  label: string
}

export type TextAnchor = {
  type?: 'text'
  quote: QuoteSelector
  position?: { start: number; end: number }
  section?: string
  code?: CodeContext
}

export type ElementAnchor = {
  type: 'element'
  selector: ElementSelector
  section?: string
}

export type Anchor = TextAnchor | ElementAnchor

export function isElementAnchor(anchor: Anchor | undefined | null): anchor is ElementAnchor {
  return !!anchor && anchor.type === 'element' && !!anchor.selector
}

export function isTextAnchor(anchor: Anchor | undefined | null): anchor is TextAnchor {
  return !!anchor && !isElementAnchor(anchor) && !!anchor.quote
}

export type AnnotationKind = 'note' | 'question' | 'suggestion' | 'correction' | 'praise'

export type AnnotationComment = {
  id: number
  annotationId: number
  content: string
  moderation: string
  visibility: string
  createdAt: string
  author: Author
}

export type Annotation = {
  id: number
  pageKey: string
  pageTitle: string
  anchor: Anchor
  quoteExact: string
  section: string
  kind?: AnnotationKind
  tags?: string[]
  status: 'open' | 'resolved'
  moderation: string
  visibility: string
  createdAt: string
  updatedAt: string
  author: Author
  comments: AnnotationComment[]
}

export type AuthProvider = {
  id: number
  type: 'github' | 'oidc'
  name: string
  issuer?: string
}

export type Capabilities = {
  anchorTypes?: AnchorType[]
  kinds?: AnnotationKind[]
  tags?: string[]
  attachments?: boolean
}

export type SiteConfig = {
  siteKey: string
  displayName: string
  themeColor: string
  locale: string
  moderationMode: 'post' | 'pre'
  providers: AuthProvider[]
  capabilities?: Capabilities
}

export type Identity = {
  id: number
  provider: string
  siteId: number
  issuer: string
  handle: string
  email?: string
  avatarUrl: string
  createdAt: string
  lastLoginAt: string
}

export type SessionView = {
  id: number
  userAgent: string
  ip: string
  createdAt: string
  lastSeenAt: string
  expiresAt: string
  current: boolean
}

export type EventMap = {
  ready: { siteKey: string }
  login: User
  logout: undefined
  created: Annotation
  updated: Annotation
  deleted: { id: number }
  error: Error
  pagechange: { pageKey: string }
  statechange: { user: User | null; annotationCount: number; loggedIn: boolean }
}

type Handler<T> = (payload: T) => void

export class Emitter {
  private handlers = new Map<keyof EventMap, Set<Handler<any>>>()

  on<K extends keyof EventMap>(event: K, handler: Handler<EventMap[K]>): () => void {
    let set = this.handlers.get(event)
    if (!set) {
      set = new Set()
      this.handlers.set(event, set)
    }
    set.add(handler)
    return () => set!.delete(handler)
  }

  emit<K extends keyof EventMap>(event: K, payload: EventMap[K]): void {
    const set = this.handlers.get(event)
    if (!set) return
    for (const handler of [...set]) {
      try {
        handler(payload)
      } catch (err) {
        console.error('[zhupi] event handler failed', event, err)
      }
    }
  }
}
