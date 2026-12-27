package api

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
)

// Only these presentation fields may cross the HTTP boundary.
type saleValue struct {
	ID     int64   `json:"id"`
	Month  string  `json:"month"`
	Area   float64 `json:"sqm"`
	Floor  string  `json:"floor"`
	Flat   string  `json:"flat,omitempty"`
	Price  float64 `json:"price"`
	PSF    float64 `json:"psf"`
	Nearby float64 `json:"nearby_psf"`
	Gap    float64 `json:"gap_pct"`
}

type valueResponse struct {
	Status    string      `json:"status"`
	Since     string      `json:"since"`
	Through   string      `json:"through"`
	Total     int         `json:"total"`
	Matched   int         `json:"matched"`
	Direction string      `json:"direction,omitempty"`
	Gap       *float64    `json:"gap_pct,omitempty"`
	Sales     []saleValue `json:"sales,omitempty"`
}

func decodeValue(raw []byte) (valueResponse, error) {
	var v valueResponse
	bad := errors.New("invalid relative value result")
	if err := json.Unmarshal(raw, &v); err != nil || v.Total < v.Matched || v.Matched != len(v.Sales) {
		return valueResponse{}, bad
	}
	for _, s := range v.Sales {
		if s.ID <= 0 || s.PSF <= 0 || s.Nearby <= 0 {
			return valueResponse{}, bad
		}
	}
	switch v.Status {
	case "ok":
		if v.Gap == nil || v.Matched == 0 || !(v.Direction == "similar" || v.Direction == "below" && *v.Gap < 0 || v.Direction == "above" && *v.Gap > 0) {
			return valueResponse{}, bad
		}
	case "limited", "no_sales", "no_location", "unsupported":
		if v.Gap != nil || v.Direction != "" || (v.Status != "limited" && v.Matched != 0) {
			return valueResponse{}, bad
		}
	default:
		return valueResponse{}, bad
	}
	return v, nil
}

func loadValueQuery(logger *slog.Logger) string {
	path := os.Getenv("RELATIVE_VALUE_QUERY")
	if path == "" {
		return ""
	}
	data, err := os.ReadFile(path)
	if err != nil || len(strings.TrimSpace(string(data))) == 0 {
		logger.Warn("Relative Value provider unavailable")
		return ""
	}
	return string(data)
}

func (s *Server) handleRelativeValue(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || id <= 0 {
		writeError(w, http.StatusBadRequest, "invalid id")
		return
	}
	if s.valueSQL == "" {
		writeError(w, http.StatusServiceUnavailable, "comparison unavailable")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	var raw []byte
	err = pgx.BeginTxFunc(ctx, s.pool, pgx.TxOptions{AccessMode: pgx.ReadOnly}, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, s.valueSQL, id).Scan(&raw)
	})
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, http.StatusNotFound, "project not found")
		return
	}
	if err != nil {
		s.logger.Warn("Relative Value unavailable", "project_id", id)
		writeError(w, http.StatusServiceUnavailable, "comparison unavailable")
		return
	}
	v, err := decodeValue(raw)
	if err != nil {
		s.logger.Error("invalid Relative Value result", "project_id", id)
		writeError(w, http.StatusInternalServerError, "comparison unavailable")
		return
	}
	w.Header().Set("Cache-Control", "public, max-age=300")
	writeJSON(w, http.StatusOK, v)
}
