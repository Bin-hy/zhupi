package domain

import "time"

type Site struct {
	ID                 int64            `json:"id"`
	Key                string           `json:"key"`
	Name               string           `json:"name"`
	DisplayName        string           `json:"displayName"`
	Status             SiteStatus       `json:"status"`
	ModerationMode     ModerationMode   `json:"moderationMode"`
	ThemeColor         string           `json:"themeColor"`
	DefaultLocale      string           `json:"defaultLocale"`
	EnabledKinds       []AnnotationKind `json:"enabledKinds"`
	ElementAnnotations bool             `json:"elementAnnotations"`
	PresetTags         []string         `json:"presetTags"`
	Origins            []string         `json:"origins"`
	CreatedAt          time.Time        `json:"createdAt"`
	UpdatedAt          time.Time        `json:"updatedAt"`
}

type User struct {
	ID           int64      `json:"id"`
	DisplayName  string     `json:"displayName"`
	AvatarURL    string     `json:"avatarUrl"`
	Status       UserStatus `json:"status"`
	IsSuperadmin bool       `json:"isSuperadmin"`
	CreatedAt    time.Time  `json:"createdAt"`
}

// Author 是批注/评论里展示的最小用户信息。
type Author struct {
	ID        int64  `json:"id"`
	Name      string `json:"name"`
	AvatarURL string `json:"avatarUrl"`
}

type Identity struct {
	ID            int64        `json:"id"`
	UserID        int64        `json:"userId"`
	Provider      ProviderType `json:"provider"`
	SiteID        int64        `json:"siteId"` // 0 = 全局（GitHub）
	Issuer        string       `json:"issuer"`
	Subject       string       `json:"subject"`
	Handle        string       `json:"handle"`
	Email         string       `json:"email,omitempty"`
	EmailVerified bool         `json:"emailVerified"`
	AvatarURL     string       `json:"avatarUrl"`
	CreatedAt     time.Time    `json:"createdAt"`
	LastLoginAt   time.Time    `json:"lastLoginAt"`
}

type Session struct {
	ID         int64      `json:"id"`
	TokenHash  string     `json:"-"`
	UserID     int64      `json:"-"`
	AuthMethod AuthMethod `json:"-"`
	UserAgent  string     `json:"userAgent"`
	IP         string     `json:"ip"`
	CreatedAt  time.Time  `json:"createdAt"`
	ExpiresAt  time.Time  `json:"expiresAt"`
	LastSeenAt time.Time  `json:"lastSeenAt"`
	RevokedAt  *time.Time `json:"revokedAt,omitempty"`
}

type QuoteSelector struct {
	Type   string `json:"type"`
	Exact  string `json:"exact"`
	Prefix string `json:"prefix"`
	Suffix string `json:"suffix"`
}

type TextPosition struct {
	Start int `json:"start"`
	End   int `json:"end"`
}

// CodeContext 描述代码块内的位置，用于把引用匹配收敛到单个 pre。
type CodeContext struct {
	BlockIndex int    `json:"blockIndex"`
	Language   string `json:"language,omitempty"`
	LineStart  int    `json:"lineStart,omitempty"`
	LineEnd    int    `json:"lineEnd,omitempty"`
	BlockHash  string `json:"blockHash,omitempty"`
}

// ElementSelector 用多个信号描述一个非文本元素，便于页面变化后恢复。
type ElementSelector struct {
	CSS         string `json:"css,omitempty"`
	Tag         string `json:"tag,omitempty"`
	Fingerprint string `json:"fingerprint,omitempty"`
	Src         string `json:"src,omitempty"`
	Alt         string `json:"alt,omitempty"`
	Label       string `json:"label,omitempty"`
}

type Anchor struct {
	// Type 为 "text"（默认）或 "element"。
	Type     string           `json:"type,omitempty"`
	Quote    *QuoteSelector   `json:"quote,omitempty"`
	Position *TextPosition    `json:"position,omitempty"`
	Section  string           `json:"section,omitempty"`
	Code     *CodeContext     `json:"code,omitempty"`
	Selector *ElementSelector `json:"selector,omitempty"`
}

// DisplayText 返回用于 quote_exact、列表与搜索的人类可读文本。
func (a Anchor) DisplayText() string {
	if a.Type == "element" && a.Selector != nil {
		return a.Selector.Label
	}
	if a.Quote != nil {
		return a.Quote.Exact
	}
	return ""
}

type Annotation struct {
	ID         int64            `json:"id"`
	SiteID     int64            `json:"-"`
	PageKey    string           `json:"pageKey"`
	PageTitle  string           `json:"pageTitle"`
	Anchor     Anchor           `json:"anchor"`
	QuoteExact string           `json:"quoteExact"`
	Section    string           `json:"section"`
	Kind       AnnotationKind   `json:"kind"`
	Tags       []string         `json:"tags"`
	Status     AnnotationStatus `json:"status"`
	Moderation ModerationStatus `json:"moderation"`
	Visibility Visibility       `json:"visibility"`
	CreatedBy  int64            `json:"-"`
	CreatedAt  time.Time        `json:"createdAt"`
	UpdatedAt  time.Time        `json:"updatedAt"`
	Author     Author           `json:"author"`
	Comments   []Comment        `json:"comments"`
}

type Comment struct {
	ID           int64            `json:"id"`
	SiteID       int64            `json:"-"`
	AnnotationID int64            `json:"annotationId"`
	UserID       int64            `json:"-"`
	Content      string           `json:"content"`
	Moderation   ModerationStatus `json:"moderation"`
	Visibility   Visibility       `json:"visibility"`
	CreatedAt    time.Time        `json:"createdAt"`
	Author       Author           `json:"author"`
}

type OIDCProvider struct {
	ID                  int64     `json:"id"`
	SiteID              int64     `json:"siteId"`
	Name                string    `json:"name"`
	Issuer              string    `json:"issuer"`
	ClientID            string    `json:"clientId"`
	ClientSecretCipher  []byte    `json:"-"`
	Scopes              []string  `json:"scopes"`
	AllowedEmailDomains []string  `json:"allowedEmailDomains"`
	Enabled             bool      `json:"enabled"`
	CreatedAt           time.Time `json:"createdAt"`
	UpdatedAt           time.Time `json:"updatedAt"`
}

type SiteAdmin struct {
	SiteID    int64     `json:"siteId"`
	UserID    int64     `json:"userId"`
	GrantedBy int64     `json:"grantedBy"`
	CreatedAt time.Time `json:"createdAt"`
}

type SiteBan struct {
	SiteID    int64     `json:"siteId"`
	UserID    int64     `json:"userId"`
	BannedBy  int64     `json:"bannedBy"`
	Reason    string    `json:"reason"`
	CreatedAt time.Time `json:"createdAt"`
}

type AuthFlow struct {
	StateHash    string
	Mode         FlowMode
	ProviderType ProviderType
	ProviderID   int64 // 0 = GitHub
	Issuer       string
	SiteID       int64
	UserID       int64 // bind 时为目标用户
	ReturnTo     string
	CodeVerifier string
	Nonce        string
	ExpiresAt    time.Time
}

// Principal 是一次请求鉴权后的主体。
type Principal struct {
	User         User
	IsSuperadmin bool
	SiteID       int64
	IsSiteAdmin  bool
	// LocalUsername 非空表示该用户使用本地账号密码登录。
	LocalUsername string
	// MustChangePassword 为 true 时，除账号相关接口外禁止访问管理 API。
	MustChangePassword bool
}

// LocalCredential 是本地超级管理员的账号密码凭据。
// 密码只保存 bcrypt 哈希，不进入 User 对象。
type LocalCredential struct {
	UserID             int64     `json:"userId"`
	Username           string    `json:"username"`
	PasswordHash       string    `json:"-"`
	MustChangePassword bool      `json:"mustChangePassword"`
	CreatedAt          time.Time `json:"createdAt"`
	UpdatedAt          time.Time `json:"updatedAt"`
}

// LocalAdminAccount 是后台管理员账号的读模型，不包含密码哈希。
type LocalAdminAccount struct {
	UserID             int64      `json:"userId"`
	Username           string     `json:"username"`
	DisplayName        string     `json:"displayName"`
	Status             UserStatus `json:"status"`
	IsSuperadmin       bool       `json:"isSuperadmin"`
	MustChangePassword bool       `json:"mustChangePassword"`
	SiteIDs            []int64    `json:"siteIds"`
	CreatedAt          time.Time  `json:"createdAt"`
}

func (p Principal) CanModerateSite(siteID int64) bool {
	return p.IsSuperadmin || (p.SiteID == siteID && p.IsSiteAdmin)
}

// SiteBanView 是管理后台展示的站点封禁信息。
type SiteBanView struct {
	UserID    int64     `json:"userId"`
	Name      string    `json:"name"`
	AvatarURL string    `json:"avatarUrl"`
	Reason    string    `json:"reason"`
	BannedBy  int64     `json:"bannedBy"`
	CreatedAt time.Time `json:"createdAt"`
}

// OverviewPending 是概览页的最近待审条目（批注或评论）。
type OverviewPending struct {
	ID         int64     `json:"id"`
	Kind       string    `json:"kind"` // annotation | comment
	SiteID     int64     `json:"siteId"`
	SiteName   string    `json:"siteName"`
	Author     Author    `json:"author"`
	QuoteExact string    `json:"quoteExact,omitempty"`
	Content    string    `json:"content,omitempty"`
	CreatedAt  time.Time `json:"createdAt"`
}
