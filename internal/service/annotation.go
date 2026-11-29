package service

import (
	"context"
	"strings"
	"unicode/utf8"

	"github.com/Bin-hy/zhupi/internal/domain"
	"github.com/Bin-hy/zhupi/internal/store"
)

type AnnotationService struct {
	annotations store.AnnotationRepo
	comments    store.CommentRepo
}

func NewAnnotationService(annotations store.AnnotationRepo, comments store.CommentRepo) *AnnotationService {
	return &AnnotationService{annotations: annotations, comments: comments}
}

type CreateAnnotationInput struct {
	PageKey   string
	PageTitle string
	Anchor    domain.Anchor
	Kind      domain.AnnotationKind
	Tags      []string
	Content   string
}

type ListInput struct {
	PageKey string
	Filter  domain.ListFilter
	Sort    domain.AnnotationSort
	Keyword string
	Kind    domain.AnnotationKind
	Tag     string
	Cursor  int64
	Limit   int
}

type UpdateAnnotationInput struct {
	Status *domain.AnnotationStatus
	Anchor *domain.Anchor
	Kind   *domain.AnnotationKind
	Tags   *[]string
}

type PageResult struct {
	Annotations []domain.Annotation `json:"annotations"`
	NextCursor  int64               `json:"nextCursor"`
	Total       int                 `json:"total"`
	Counts      FilterCounts        `json:"counts"`
}

// FilterCounts 是当前页在各筛选条件下的条数。
type FilterCounts struct {
	All      int `json:"all"`
	Mine     int `json:"mine"`
	Resolved int `json:"resolved"`
	Pending  int `json:"pending"`
}

func (s *AnnotationService) ListPage(ctx context.Context, p domain.Principal, site domain.Site, in ListInput) (PageResult, error) {
	pageKey := strings.TrimSpace(in.PageKey)
	if pageKey == "" || len(pageKey) > 512 {
		return PageResult{}, domain.Invalid("validation_error", "pageKey 需为 1–512 字符")
	}
	filter := in.Filter
	if filter == "" {
		filter = domain.ListAll
	}
	if !filter.Valid() {
		return PageResult{}, domain.Invalid("invalid_filter", "不支持的筛选条件")
	}
	sort := in.Sort
	if sort == "" {
		sort = domain.SortPosition
	}
	if !sort.Valid() {
		return PageResult{}, domain.Invalid("invalid_sort", "不支持的排序方式")
	}
	if (filter == domain.ListMine || filter == domain.ListPending) && p.User.ID == 0 {
		return PageResult{}, domain.Unauthorized("该筛选需要登录")
	}
	keyword := strings.TrimSpace(in.Keyword)
	if len([]rune(keyword)) > 100 {
		keyword = string([]rune(keyword)[:100])
	}
	kind := domain.AnnotationKind(strings.TrimSpace(string(in.Kind)))
	if kind == "all" {
		kind = ""
	}
	if kind != "" && !kind.Valid() {
		return PageResult{}, domain.Invalid("invalid_kind", "不支持的批注类型")
	}
	tag := strings.TrimSpace(in.Tag)
	if tag != "" && !withinRunes(tag, 1, 20) {
		return PageResult{}, domain.Invalid("invalid_tag", "标签需为 1–20 字")
	}
	include := p.IsSuperadmin || p.IsSiteAdmin
	list, next, err := s.annotations.ListAnnotations(ctx, store.AnnotationQuery{
		SiteID:            site.ID,
		PageKey:           pageKey,
		ViewerID:          p.User.ID,
		Filter:            filter,
		Sort:              sort,
		Keyword:           keyword,
		Kind:              kind,
		Tag:               tag,
		IncludeUnapproved: include,
		Cursor:            in.Cursor,
		Limit:             in.Limit,
	})
	if err != nil {
		return PageResult{}, err
	}
	counts, err := s.annotations.CountPageAnnotationsByFilter(ctx, site.ID, pageKey, p.User.ID, include)
	if err != nil {
		return PageResult{}, err
	}
	return PageResult{
		Annotations: list,
		NextCursor:  next,
		Total:       counts[domain.ListAll],
		Counts: FilterCounts{
			All:      counts[domain.ListAll],
			Mine:     counts[domain.ListMine],
			Resolved: counts[domain.ListResolved],
			Pending:  counts[domain.ListPending],
		},
	}, nil
}

func (s *AnnotationService) Create(ctx context.Context, p domain.Principal, site domain.Site, in CreateAnnotationInput) (domain.Annotation, error) {
	if p.User.ID == 0 {
		return domain.Annotation{}, domain.ErrUnauthorized
	}
	pageKey := strings.TrimSpace(in.PageKey)
	if pageKey == "" || len(pageKey) > 512 {
		return domain.Annotation{}, domain.Invalid("validation_error", "pageKey 需为 1–512 字符")
	}
	content := strings.TrimSpace(in.Content)
	if !withinRunes(content, 1, 4000) {
		return domain.Annotation{}, domain.Invalid("validation_error", "批注内容需为 1–4000 字")
	}
	kind := in.Kind
	if kind == "" {
		kind = defaultSiteKind(site)
	}
	if !kind.Valid() {
		return domain.Annotation{}, domain.Invalid("validation_error", "不支持的批注类型")
	}
	if !siteEnablesKind(site, kind) {
		return domain.Annotation{}, domain.Invalid("validation_error", "该站点未启用此批注类型")
	}
	anchor, err := normalizeAnchor(in.Anchor)
	if err != nil {
		return domain.Annotation{}, err
	}
	if anchor.Type == "element" && !site.ElementAnnotations {
		return domain.Annotation{}, domain.Invalid("validation_error", "该站点未启用元素批注")
	}
	tags, err := normalizeAnnotationTags(site.PresetTags, in.Tags)
	if err != nil {
		return domain.Annotation{}, err
	}

	moderation := domain.ModerationApproved
	if site.ModerationMode == domain.ModerationPre {
		moderation = domain.ModerationPending
	}
	a := domain.Annotation{
		SiteID:     site.ID,
		PageKey:    pageKey,
		PageTitle:  truncate(strings.TrimSpace(in.PageTitle), 200),
		Anchor:     anchor,
		QuoteExact: anchor.DisplayText(),
		Section:    anchor.Section,
		Kind:       kind,
		Tags:       tags,
		Status:     domain.AnnotationOpen,
		Moderation: moderation,
		Visibility: domain.VisibilityVisible,
		CreatedBy:  p.User.ID,
	}
	return s.annotations.CreateAnnotation(ctx, a, content)
}

func (s *AnnotationService) Update(ctx context.Context, p domain.Principal, site domain.Site, id int64, in UpdateAnnotationInput) (domain.Annotation, error) {
	a, err := s.annotations.AnnotationByID(ctx, site.ID, id)
	if err != nil {
		return domain.Annotation{}, err
	}
	if !canManage(p, a.CreatedBy) {
		return domain.Annotation{}, domain.ErrForbidden
	}
	if in.Status == nil && in.Anchor == nil && in.Kind == nil && in.Tags == nil {
		return domain.Annotation{}, domain.Invalid("validation_error", "至少需要 status、anchor、kind 或 tags")
	}

	var anchor *domain.Anchor
	if in.Anchor != nil {
		normalized, err := normalizeAnchor(*in.Anchor)
		if err != nil {
			return domain.Annotation{}, err
		}
		if normalized.Type == "element" && !site.ElementAnnotations {
			return domain.Annotation{}, domain.Invalid("validation_error", "该站点未启用元素批注")
		}
		anchor = &normalized
	}
	if in.Status != nil && !in.Status.Valid() {
		return domain.Annotation{}, domain.Invalid("validation_error", "不支持的批注状态")
	}
	if in.Kind != nil {
		if !in.Kind.Valid() {
			return domain.Annotation{}, domain.Invalid("validation_error", "不支持的批注类型")
		}
		if !siteEnablesKind(site, *in.Kind) {
			return domain.Annotation{}, domain.Invalid("validation_error", "该站点未启用此批注类型")
		}
	}
	var tags *[]string
	if in.Tags != nil {
		normalized, err := normalizeAnnotationTags(site.PresetTags, *in.Tags)
		if err != nil {
			return domain.Annotation{}, err
		}
		tags = &normalized
	}

	if in.Status != nil {
		if err := s.annotations.UpdateAnnotationStatus(ctx, site.ID, id, *in.Status); err != nil {
			return domain.Annotation{}, err
		}
	}
	if in.Kind != nil {
		if err := s.annotations.UpdateAnnotationKind(ctx, site.ID, id, *in.Kind); err != nil {
			return domain.Annotation{}, err
		}
	}
	if tags != nil {
		if err := s.annotations.UpdateAnnotationTags(ctx, site.ID, id, *tags); err != nil {
			return domain.Annotation{}, err
		}
	}
	if anchor != nil {
		if err := s.annotations.UpdateAnnotationAnchor(ctx, site.ID, id, *anchor); err != nil {
			return domain.Annotation{}, err
		}
	}
	return s.annotations.AnnotationByID(ctx, site.ID, id)
}

func (s *AnnotationService) Resolve(ctx context.Context, p domain.Principal, site domain.Site, id int64, resolved bool) error {
	status := domain.AnnotationOpen
	if resolved {
		status = domain.AnnotationResolved
	}
	_, err := s.Update(ctx, p, site, id, UpdateAnnotationInput{Status: &status})
	return err
}

func (s *AnnotationService) Delete(ctx context.Context, p domain.Principal, siteID, id int64) error {
	a, err := s.annotations.AnnotationByID(ctx, siteID, id)
	if err != nil {
		return err
	}
	if !canManage(p, a.CreatedBy) {
		return domain.ErrForbidden
	}
	return s.annotations.SoftDeleteAnnotation(ctx, siteID, id)
}

func (s *AnnotationService) AddComment(ctx context.Context, p domain.Principal, site domain.Site, annotationID int64, content string) (domain.Comment, error) {
	if p.User.ID == 0 {
		return domain.Comment{}, domain.ErrUnauthorized
	}
	a, err := s.annotations.AnnotationByID(ctx, site.ID, annotationID)
	if err != nil {
		return domain.Comment{}, err
	}
	if !canManage(p, a.CreatedBy) && (a.Moderation != domain.ModerationApproved || a.Visibility != domain.VisibilityVisible) {
		return domain.Comment{}, domain.ErrNotFound
	}
	content = strings.TrimSpace(content)
	if !withinRunes(content, 1, 4000) {
		return domain.Comment{}, domain.Invalid("validation_error", "回复内容需为 1–4000 字")
	}
	moderation := domain.ModerationApproved
	if site.ModerationMode == domain.ModerationPre {
		moderation = domain.ModerationPending
	}
	return s.comments.CreateComment(ctx, domain.Comment{
		SiteID:       site.ID,
		AnnotationID: annotationID,
		UserID:       p.User.ID,
		Content:      content,
		Moderation:   moderation,
		Visibility:   domain.VisibilityVisible,
	})
}

func (s *AnnotationService) DeleteComment(ctx context.Context, p domain.Principal, siteID, id int64) error {
	c, err := s.comments.CommentByID(ctx, siteID, id)
	if err != nil {
		return err
	}
	if !canManage(p, c.UserID) {
		return domain.ErrForbidden
	}
	return s.comments.SoftDeleteComment(ctx, siteID, id)
}

func canManage(p domain.Principal, authorID int64) bool {
	return p.User.ID == authorID || p.IsSuperadmin || p.IsSiteAdmin
}

func siteKinds(site domain.Site) []domain.AnnotationKind {
	if len(site.EnabledKinds) == 0 {
		return domain.AllAnnotationKinds()
	}
	return site.EnabledKinds
}

func defaultSiteKind(site domain.Site) domain.AnnotationKind {
	return siteKinds(site)[0]
}

func siteEnablesKind(site domain.Site, kind domain.AnnotationKind) bool {
	for _, candidate := range siteKinds(site) {
		if candidate == kind {
			return true
		}
	}
	return false
}

func normalizeAnnotationTags(presets, raw []string) ([]string, error) {
	if len(raw) == 0 {
		return []string{}, nil
	}
	if len(raw) > 5 {
		return nil, domain.Invalid("validation_error", "标签最多 5 个")
	}
	allowed := map[string]bool{}
	for _, preset := range presets {
		allowed[preset] = true
	}
	out := make([]string, 0, len(raw))
	seen := map[string]bool{}
	for _, item := range raw {
		tag := strings.TrimSpace(item)
		if !withinRunes(tag, 1, 20) {
			return nil, domain.Invalid("validation_error", "标签需为 1–20 字")
		}
		if seen[tag] {
			return nil, domain.Invalid("validation_error", "标签不能重复")
		}
		if !allowed[tag] {
			return nil, domain.Invalid("validation_error", "标签不在站点预设中")
		}
		seen[tag] = true
		out = append(out, tag)
	}
	return out, nil
}

func normalizeAnchorType(t string) string {
	t = strings.ToLower(strings.TrimSpace(t))
	if t == "" {
		return "text"
	}
	return t
}

func normalizeAnchor(a domain.Anchor) (domain.Anchor, error) {
	a.Type = normalizeAnchorType(a.Type)
	a.Section = strings.TrimSpace(a.Section)
	switch a.Type {
	case "text":
		if a.Quote == nil {
			return a, domain.Invalid("validation_error", "缺少锚点文本")
		}
		a.Quote.Exact = strings.TrimSpace(a.Quote.Exact)
		if a.Quote.Type == "" {
			a.Quote.Type = "TextQuoteSelector"
		}
		a.Selector = nil
	case "element":
		if a.Selector != nil {
			a.Selector.CSS = strings.TrimSpace(a.Selector.CSS)
			a.Selector.Tag = strings.ToLower(strings.TrimSpace(a.Selector.Tag))
			a.Selector.Fingerprint = strings.TrimSpace(a.Selector.Fingerprint)
			a.Selector.Src = strings.TrimSpace(a.Selector.Src)
			a.Selector.Alt = strings.TrimSpace(a.Selector.Alt)
			a.Selector.Label = strings.TrimSpace(a.Selector.Label)
		}
		// 元素锚点不携带 quote/code，避免旧客户端把 label 当作正文高亮。
		a.Quote = nil
		a.Position = nil
		a.Code = nil
	}
	if err := validateAnchor(a); err != nil {
		return a, err
	}
	return a, nil
}

func validateAnchor(a domain.Anchor) error {
	switch normalizeAnchorType(a.Type) {
	case "text":
		if a.Quote == nil {
			return domain.Invalid("validation_error", "缺少锚点文本")
		}
		if !withinRunes(a.Quote.Exact, 1, 2000) {
			return domain.Invalid("validation_error", "锚点文本需为 1–2000 字")
		}
		if !withinRunes(a.Quote.Prefix, 0, 500) || !withinRunes(a.Quote.Suffix, 0, 500) {
			return domain.Invalid("validation_error", "锚点上下文过长")
		}
		if a.Position != nil && (a.Position.Start < 0 || a.Position.End < a.Position.Start) {
			return domain.Invalid("validation_error", "字符偏移不合法")
		}
		if a.Code != nil {
			if a.Code.BlockIndex < 0 {
				return domain.Invalid("validation_error", "代码块位置不合法")
			}
			if a.Code.LineStart < 0 || a.Code.LineEnd < 0 {
				return domain.Invalid("validation_error", "代码行号不合法")
			}
			if a.Code.LineEnd > 0 && a.Code.LineStart > a.Code.LineEnd {
				return domain.Invalid("validation_error", "代码行号不合法")
			}
			if !withinRunes(a.Code.Language, 0, 32) {
				return domain.Invalid("validation_error", "代码语言标识过长")
			}
			if a.Code.BlockHash != "" && !isHex(a.Code.BlockHash) {
				return domain.Invalid("validation_error", "代码块哈希不合法")
			}
		}
	case "element":
		s := a.Selector
		if s == nil {
			return domain.Invalid("validation_error", "缺少元素选择器")
		}
		if !withinRunes(s.Label, 1, 200) {
			return domain.Invalid("validation_error", "元素描述需为 1–200 字")
		}
		if s.CSS == "" && s.Fingerprint == "" {
			return domain.Invalid("validation_error", "元素锚点缺少定位信息")
		}
		if len(s.CSS) > 1000 {
			return domain.Invalid("validation_error", "元素 CSS 路径过长")
		}
		if s.Tag != "" && (!withinRunes(s.Tag, 1, 32) || !isElementTag(s.Tag)) {
			return domain.Invalid("validation_error", "元素标签不合法")
		}
		if s.Fingerprint != "" && !isHex(s.Fingerprint) {
			return domain.Invalid("validation_error", "元素指纹不合法")
		}
		if len(s.Src) > 1000 || len(s.Alt) > 1000 {
			return domain.Invalid("validation_error", "元素描述过长")
		}
	default:
		return domain.Invalid("validation_error", "不支持的锚点类型")
	}
	if !withinRunes(a.Section, 0, 200) {
		return domain.Invalid("validation_error", "章节标题过长")
	}
	return nil
}

func isElementTag(s string) bool {
	for _, c := range s {
		if (c < 'a' || c > 'z') && (c < '0' || c > '9') && c != '-' {
			return false
		}
	}
	return true
}

func isHex(s string) bool {
	if len(s) == 0 || len(s) > 64 {
		return false
	}
	for _, c := range s {
		if (c < '0' || c > '9') && (c < 'a' || c > 'f') && (c < 'A' || c > 'F') {
			return false
		}
	}
	return true
}

func withinRunes(s string, min, max int) bool {
	n := utf8.RuneCountInString(s)
	return n >= min && n <= max
}
