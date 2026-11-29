package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/Bin-hy/zhupi/internal/domain"
)

const annotationSelect = `
	a.id, a.site_id, a.page_key, a.page_title, a.anchor_json, a.quote_exact, a.section, a.kind, a.tags_json,
	a.status, a.moderation, a.visibility, a.created_by, a.created_at, a.updated_at,
	u.id, u.display_name, u.avatar_url`

func scanAnnotationRow(row interface{ Scan(...any) error }) (domain.Annotation, error) {
	var (
		a         domain.Annotation
		anchorRaw string
		tagsRaw   string
		created   int64
		updated   int64
	)
	if err := row.Scan(&a.ID, &a.SiteID, &a.PageKey, &a.PageTitle, &anchorRaw, &a.QuoteExact, &a.Section, &a.Kind, &tagsRaw,
		&a.Status, &a.Moderation, &a.Visibility, &a.CreatedBy, &created, &updated,
		&a.Author.ID, &a.Author.Name, &a.Author.AvatarURL); err != nil {
		return domain.Annotation{}, err
	}
	if err := json.Unmarshal([]byte(anchorRaw), &a.Anchor); err != nil {
		return domain.Annotation{}, fmt.Errorf("解析锚点失败 (annotation %d): %w", a.ID, err)
	}
	if tagsRaw != "" {
		if err := json.Unmarshal([]byte(tagsRaw), &a.Tags); err != nil {
			return domain.Annotation{}, fmt.Errorf("解析标签失败 (annotation %d): %w", a.ID, err)
		}
	}
	if a.Tags == nil {
		a.Tags = []string{}
	}
	a.CreatedAt = fromUnix(created)
	a.UpdatedAt = fromUnix(updated)
	a.Comments = []domain.Comment{}
	return a, nil
}

func (s *Store) CreateAnnotation(ctx context.Context, a domain.Annotation, firstComment string) (domain.Annotation, error) {
	anchorJSON, err := json.Marshal(a.Anchor)
	if err != nil {
		return domain.Annotation{}, err
	}
	now := time.Now()
	if a.Status == "" {
		a.Status = domain.AnnotationOpen
	}
	if a.Kind == "" {
		a.Kind = domain.KindNote
	}
	if a.Tags == nil {
		a.Tags = []string{}
	}
	tagsJSON, err := json.Marshal(a.Tags)
	if err != nil {
		return domain.Annotation{}, err
	}
	if a.Moderation == "" {
		a.Moderation = domain.ModerationApproved
	}
	if a.Visibility == "" {
		a.Visibility = domain.VisibilityVisible
	}

	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return domain.Annotation{}, err
	}
	defer tx.Rollback()

	res, err := tx.ExecContext(ctx, `
		INSERT INTO annotations
			(site_id, page_key, page_title, anchor_json, quote_exact, section, kind, tags_json, status, moderation, visibility, created_by, created_at, updated_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		a.SiteID, a.PageKey, a.PageTitle, string(anchorJSON), a.QuoteExact, a.Section, a.Kind, string(tagsJSON),
		a.Status, a.Moderation, a.Visibility, a.CreatedBy, toUnix(now), toUnix(now))
	if err != nil {
		return domain.Annotation{}, err
	}
	id, err := res.LastInsertId()
	if err != nil {
		return domain.Annotation{}, err
	}
	if _, err := tx.ExecContext(ctx, `
		INSERT INTO comments (site_id, annotation_id, user_id, content, moderation, visibility, is_initial, created_at)
		VALUES (?, ?, ?, ?, ?, ?, 1, ?)`,
		a.SiteID, id, a.CreatedBy, firstComment, domain.ModerationApproved, domain.VisibilityVisible, toUnix(now)); err != nil {
		return domain.Annotation{}, err
	}
	if err := tx.Commit(); err != nil {
		return domain.Annotation{}, err
	}
	return s.AnnotationByID(ctx, a.SiteID, id)
}

func (s *Store) AnnotationByID(ctx context.Context, siteID, id int64) (domain.Annotation, error) {
	row := s.db.QueryRowContext(ctx, `SELECT `+annotationSelect+`
		FROM annotations a JOIN users u ON u.id = a.created_by
		WHERE a.site_id = ? AND a.id = ?`, siteID, id)
	a, err := scanAnnotationRow(row)
	if errors.Is(err, sql.ErrNoRows) {
		return domain.Annotation{}, domain.ErrNotFound
	}
	if err != nil {
		return domain.Annotation{}, err
	}
	comments, err := s.loadComments(ctx, siteID, []int64{a.ID}, 0, true)
	if err != nil {
		return domain.Annotation{}, err
	}
	if cs := comments[a.ID]; cs != nil {
		a.Comments = cs
	}
	return a, nil
}

func (s *Store) ListAnnotations(ctx context.Context, q AnnotationQuery) ([]domain.Annotation, int64, error) {
	limit := q.Limit
	if limit <= 0 || limit > 200 {
		limit = 100
	}
	filter := q.Filter
	if filter == "" {
		filter = domain.ListAll
	}

	conds := []string{"a.site_id = ?", "a.page_key = ?", "a.visibility <> 'deleted'"}
	args := []any{q.SiteID, q.PageKey}
	visibleCond := "((a.moderation = 'approved' AND a.visibility = 'visible') OR a.created_by = ?)"

	switch filter {
	case domain.ListMine:
		if q.ViewerID == 0 {
			return []domain.Annotation{}, 0, nil
		}
		conds = append(conds, "a.created_by = ?")
		args = append(args, q.ViewerID)
	case domain.ListPending:
		if q.ViewerID == 0 {
			return []domain.Annotation{}, 0, nil
		}
		conds = append(conds, "a.created_by = ?", "a.moderation = 'pending'")
		args = append(args, q.ViewerID)
	case domain.ListResolved:
		if !q.IncludeUnapproved {
			conds = append(conds, visibleCond)
			args = append(args, q.ViewerID)
		}
		conds = append(conds, "a.status = 'resolved'")
	default: // all
		if !q.IncludeUnapproved {
			conds = append(conds, visibleCond)
			args = append(args, q.ViewerID)
		}
	}
	if q.Kind != "" && q.Kind != "all" {
		conds = append(conds, "a.kind = ?")
		args = append(args, string(q.Kind))
	}
	if q.Tag != "" {
		conds = append(conds, "EXISTS (SELECT 1 FROM json_each(a.tags_json) WHERE json_each.value = ?)")
		args = append(args, q.Tag)
	}
	if keyword := strings.TrimSpace(q.Keyword); keyword != "" {
		like := likePattern(keyword)
		include := 0
		if q.IncludeUnapproved {
			include = 1
		}
		conds = append(conds, `(a.quote_exact LIKE ? ESCAPE '\' OR a.page_title LIKE ? ESCAPE '\'
			OR a.section LIKE ? ESCAPE '\' OR u.display_name LIKE ? ESCAPE '\'
			OR EXISTS (
				SELECT 1 FROM comments c JOIN users cu ON cu.id = c.user_id
				WHERE c.annotation_id = a.id AND c.visibility <> 'deleted'
					AND (c.content LIKE ? ESCAPE '\' OR cu.display_name LIKE ? ESCAPE '\')
					AND ((c.moderation = 'approved' AND c.visibility = 'visible') OR c.user_id = ? OR ? = 1)
			))`)
		args = append(args, like, like, like, like, like, like, q.ViewerID, include)
	}

	sort := q.Sort
	if !sort.Valid() {
		sort = domain.SortPosition
	}
	order := "a.id ASC"
	if sort == domain.SortNewest {
		if q.Cursor > 0 {
			conds = append(conds, "a.id < ?")
			args = append(args, q.Cursor)
		}
		order = "a.id DESC"
	} else {
		conds = append(conds, "a.id > ?")
		args = append(args, q.Cursor)
	}
	args = append(args, limit+1)

	rows, err := s.db.QueryContext(ctx, `
		SELECT `+annotationSelect+`
		FROM annotations a JOIN users u ON u.id = a.created_by
		WHERE `+strings.Join(conds, " AND ")+`
		ORDER BY `+order+` LIMIT ?`, args...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()

	out := make([]domain.Annotation, 0)
	for rows.Next() {
		a, err := scanAnnotationRow(rows)
		if err != nil {
			return nil, 0, err
		}
		out = append(out, a)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	var next int64
	if len(out) > limit {
		next = out[limit-1].ID
		out = out[:limit]
	}
	if len(out) > 0 {
		ids := make([]int64, len(out))
		for i := range out {
			ids[i] = out[i].ID
		}
		comments, err := s.loadComments(ctx, q.SiteID, ids, q.ViewerID, q.IncludeUnapproved)
		if err != nil {
			return nil, 0, err
		}
		for i := range out {
			if cs := comments[out[i].ID]; cs != nil {
				out[i].Comments = cs
			}
		}
	}
	return out, next, nil
}

func (s *Store) UpdateAnnotationAnchor(ctx context.Context, siteID, id int64, anchor domain.Anchor) error {
	raw, err := json.Marshal(anchor)
	if err != nil {
		return err
	}
	res, err := s.db.ExecContext(ctx, `
		UPDATE annotations
		SET anchor_json = ?, quote_exact = ?, section = ?, updated_at = ?
		WHERE site_id = ? AND id = ?`,
		string(raw), anchor.DisplayText(), anchor.Section, time.Now().Unix(), siteID, id)
	if err != nil {
		return err
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return domain.ErrNotFound
	}
	return nil
}

func (s *Store) UpdateAnnotationKind(ctx context.Context, siteID, id int64, kind domain.AnnotationKind) error {
	res, err := s.db.ExecContext(ctx, `
		UPDATE annotations
		SET kind = ?, updated_at = ?
		WHERE site_id = ? AND id = ?`,
		string(kind), time.Now().Unix(), siteID, id)
	if err != nil {
		return err
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return domain.ErrNotFound
	}
	return nil
}

func (s *Store) UpdateAnnotationTags(ctx context.Context, siteID, id int64, tags []string) error {
	if tags == nil {
		tags = []string{}
	}
	raw, err := json.Marshal(tags)
	if err != nil {
		return err
	}
	res, err := s.db.ExecContext(ctx, `
		UPDATE annotations
		SET tags_json = ?, updated_at = ?
		WHERE site_id = ? AND id = ?`,
		string(raw), time.Now().Unix(), siteID, id)
	if err != nil {
		return err
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return domain.ErrNotFound
	}
	return nil
}

func (s *Store) ListAnnotationsForModeration(ctx context.Context, siteID int64, status domain.ModerationStatus, keyword string, cursor int64, limit int) ([]domain.Annotation, int64, error) {
	if limit <= 0 || limit > 200 {
		limit = 50
	}
	conds := []string{"a.site_id = ?", "a.moderation = ?", "a.visibility <> 'deleted'", "a.id > ?"}
	args := []any{siteID, status, cursor}
	if keyword != "" {
		like := likePattern(keyword)
		conds = append(conds, `(a.quote_exact LIKE ? ESCAPE '\' OR a.page_title LIKE ? ESCAPE '\' OR a.section LIKE ? ESCAPE '\' OR u.display_name LIKE ? ESCAPE '\' OR EXISTS (SELECT 1 FROM comments c2 WHERE c2.annotation_id = a.id AND c2.visibility <> 'deleted' AND c2.content LIKE ? ESCAPE '\'))`)
		args = append(args, like, like, like, like, like)
	}
	args = append(args, limit+1)
	rows, err := s.db.QueryContext(ctx, `
		SELECT `+annotationSelect+`
		FROM annotations a JOIN users u ON u.id = a.created_by
		WHERE `+strings.Join(conds, " AND ")+`
		ORDER BY a.id ASC LIMIT ?`, args...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()

	out := make([]domain.Annotation, 0)
	for rows.Next() {
		a, err := scanAnnotationRow(rows)
		if err != nil {
			return nil, 0, err
		}
		out = append(out, a)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	var next int64
	if len(out) > limit {
		next = out[limit-1].ID
		out = out[:limit]
	}
	if len(out) > 0 {
		ids := make([]int64, len(out))
		for i := range out {
			ids[i] = out[i].ID
		}
		comments, err := s.loadComments(ctx, siteID, ids, 0, true)
		if err != nil {
			return nil, 0, err
		}
		for i := range out {
			if cs := comments[out[i].ID]; cs != nil {
				out[i].Comments = cs
			}
		}
	}
	return out, next, nil
}

// AnnotationsByIDs 批量读取批注，用于给评论审核队列补全父批注上下文。
func (s *Store) AnnotationsByIDs(ctx context.Context, siteID int64, ids []int64) (map[int64]domain.Annotation, error) {
	out := make(map[int64]domain.Annotation, len(ids))
	if len(ids) == 0 {
		return out, nil
	}
	args := append([]any{siteID}, int64Args(ids)...)
	rows, err := s.db.QueryContext(ctx, `
		SELECT `+annotationSelect+`
		FROM annotations a JOIN users u ON u.id = a.created_by
		WHERE a.site_id = ? AND `+inClause("a.id", len(ids)), args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		a, err := scanAnnotationRow(rows)
		if err != nil {
			return nil, err
		}
		out[a.ID] = a
	}
	return out, rows.Err()
}

// FirstCommentsByAnnotationIDs 批量读取每条批注的首条评论（批注正文），用于审核列表的父级上下文。
func (s *Store) FirstCommentsByAnnotationIDs(ctx context.Context, siteID int64, ids []int64) (map[int64]string, error) {
	out := make(map[int64]string, len(ids))
	if len(ids) == 0 {
		return out, nil
	}
	args := append([]any{siteID}, int64Args(ids)...)
	rows, err := s.db.QueryContext(ctx, `
		SELECT c.annotation_id, c.content
		FROM comments c
		WHERE c.site_id = ? AND c.is_initial = 1 AND `+inClause("c.annotation_id", len(ids)), args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var annotationID int64
		var content string
		if err := rows.Scan(&annotationID, &content); err != nil {
			return nil, err
		}
		out[annotationID] = content
	}
	return out, rows.Err()
}

// CountAnnotationsForModeration 返回各审核状态下的批注数量。
func (s *Store) CountAnnotationsForModeration(ctx context.Context, siteID int64) (map[domain.ModerationStatus]int, error) {
	out := map[domain.ModerationStatus]int{
		domain.ModerationPending: 0, domain.ModerationApproved: 0, domain.ModerationRejected: 0,
	}
	rows, err := s.db.QueryContext(ctx, `
		SELECT moderation, COUNT(*)
		FROM annotations
		WHERE site_id = ? AND visibility <> 'deleted'
		GROUP BY moderation`, siteID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var status domain.ModerationStatus
		var n int
		if err := rows.Scan(&status, &n); err != nil {
			return nil, err
		}
		out[status] = n
	}
	return out, rows.Err()
}

// likePattern 构造 SQLite LIKE 模式，转义通配符，配合 ESCAPE '\' 使用。
func likePattern(s string) string {
	s = strings.ReplaceAll(s, `\`, `\\`)
	s = strings.ReplaceAll(s, `%`, `\%`)
	s = strings.ReplaceAll(s, `_`, `\_`)
	return "%" + s + "%"
}

func (s *Store) UpdateAnnotationStatus(ctx context.Context, siteID, id int64, status domain.AnnotationStatus) error {
	return s.updateAnnotation(ctx, siteID, id, `status = ?`, status)
}

func (s *Store) SetAnnotationVisibility(ctx context.Context, siteID, id int64, v domain.Visibility) error {
	return s.updateAnnotation(ctx, siteID, id, `visibility = ?`, v)
}

func (s *Store) SetAnnotationModeration(ctx context.Context, siteID, id int64, m domain.ModerationStatus) error {
	return s.updateAnnotation(ctx, siteID, id, `moderation = ?`, m)
}

func (s *Store) SoftDeleteAnnotation(ctx context.Context, siteID, id int64) error {
	return s.SetAnnotationVisibility(ctx, siteID, id, domain.VisibilityDeleted)
}

func (s *Store) updateAnnotation(ctx context.Context, siteID, id int64, setClause string, args ...any) error {
	query := `UPDATE annotations SET ` + setClause + `, updated_at = ? WHERE site_id = ? AND id = ?`
	args = append(args, time.Now().Unix(), siteID, id)
	res, err := s.db.ExecContext(ctx, query, args...)
	if err != nil {
		return err
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return domain.ErrNotFound
	}
	return nil
}

func (s *Store) loadComments(ctx context.Context, siteID int64, annotationIDs []int64, viewerID int64, includeUnapproved bool) (map[int64][]domain.Comment, error) {
	result := make(map[int64][]domain.Comment, len(annotationIDs))
	if len(annotationIDs) == 0 {
		return result, nil
	}
	placeholders := strings.TrimSuffix(strings.Repeat("?,", len(annotationIDs)), ",")
	args := make([]any, 0, len(annotationIDs)+3)
	args = append(args, siteID)
	for _, id := range annotationIDs {
		args = append(args, id)
	}
	include := 0
	if includeUnapproved {
		include = 1
	}
	args = append(args, viewerID, include)

	rows, err := s.db.QueryContext(ctx, `
		SELECT c.id, c.site_id, c.annotation_id, c.user_id, c.content, c.moderation, c.visibility, c.created_at,
		       u.id, u.display_name, u.avatar_url
		FROM comments c JOIN users u ON u.id = c.user_id
		WHERE c.site_id = ? AND c.annotation_id IN (`+placeholders+`)
			AND c.visibility <> 'deleted'
			AND ((c.moderation = 'approved' AND c.visibility = 'visible') OR c.user_id = ? OR ? = 1)
		ORDER BY c.id ASC`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	for rows.Next() {
		var (
			c       domain.Comment
			created int64
		)
		if err := rows.Scan(&c.ID, &c.SiteID, &c.AnnotationID, &c.UserID, &c.Content,
			&c.Moderation, &c.Visibility, &created, &c.Author.ID, &c.Author.Name, &c.Author.AvatarURL); err != nil {
			return nil, err
		}
		c.CreatedAt = fromUnix(created)
		result[c.AnnotationID] = append(result[c.AnnotationID], c)
	}
	return result, rows.Err()
}

func (s *Store) CountPageAnnotations(ctx context.Context, siteID int64, pageKey string, viewerID int64, includeUnapproved bool) (int, error) {
	if pageKey == "" {
		return 0, nil
	}
	include := 0
	if includeUnapproved {
		include = 1
	}
	var n int
	err := s.db.QueryRowContext(ctx, `
		SELECT COUNT(*)
		FROM annotations a
		WHERE a.site_id = ? AND a.page_key = ? AND a.visibility <> 'deleted'
			AND ((a.moderation = 'approved' AND a.visibility = 'visible') OR a.created_by = ? OR ? = 1)`,
		siteID, pageKey, viewerID, include).Scan(&n)
	return n, err
}

// CountPageAnnotationsByFilter 一次查询返回当前页各筛选条件下的条数，供面板标签展示。
func (s *Store) CountPageAnnotationsByFilter(ctx context.Context, siteID int64, pageKey string, viewerID int64, includeUnapproved bool) (map[domain.ListFilter]int, error) {
	out := map[domain.ListFilter]int{
		domain.ListAll: 0, domain.ListMine: 0, domain.ListResolved: 0, domain.ListPending: 0,
	}
	if pageKey == "" {
		return out, nil
	}
	visible := "((a.moderation = 'approved' AND a.visibility = 'visible') OR a.created_by = ?)"
	args := []any{}
	if includeUnapproved {
		visible = "1 = 1"
	} else {
		// visible 条件在 SQL 中出现两次，需要两个占位参数。
		args = append(args, viewerID, viewerID)
	}
	args = append(args, viewerID, viewerID, siteID, pageKey)
	var all, mine, resolved, pending int
	err := s.db.QueryRowContext(ctx, `
		SELECT
			COALESCE(SUM(CASE WHEN `+visible+` THEN 1 ELSE 0 END), 0),
			COALESCE(SUM(CASE WHEN a.created_by = ? THEN 1 ELSE 0 END), 0),
			COALESCE(SUM(CASE WHEN `+visible+` AND a.status = 'resolved' THEN 1 ELSE 0 END), 0),
			COALESCE(SUM(CASE WHEN a.created_by = ? AND a.moderation = 'pending' THEN 1 ELSE 0 END), 0)
		FROM annotations a
		WHERE a.site_id = ? AND a.page_key = ? AND a.visibility <> 'deleted'`,
		args...).Scan(&all, &mine, &resolved, &pending)
	if err != nil {
		return nil, err
	}
	out[domain.ListAll] = all
	out[domain.ListMine] = mine
	out[domain.ListResolved] = resolved
	out[domain.ListPending] = pending
	return out, nil
}
