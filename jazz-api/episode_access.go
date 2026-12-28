package main

import (
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/google/uuid"
)

func (app *application) episodeAgentAllowed(r *http.Request, token, owner string) bool {
	if owner == "" || len(token) < 32 || len(token) > 128 {
		return false
	}
	hash := sha256.Sum256([]byte(token))
	// The automation credential is provisioned separately in Secret Manager.
	configured, err := hex.DecodeString(os.Getenv("EPISODE_SUBMIT_SHA256"))
	if err == nil && subtle.ConstantTimeCompare(hash[:], configured) == 1 {
		return true
	}
	var ok bool
	err = app.db.QueryRow(r.Context(), `SELECT EXISTS(SELECT FROM wb_episode_agents a JOIN app_users u ON a.user_id=u.id WHERE a.digest=$1 AND u.auth_subject=$2)`, hash[:], owner).Scan(&ok)
	return err == nil && ok
}

func (app *application) episodeAgents(w http.ResponseWriter, r *http.Request) {
	owner := app.wb.cfg.OwnerSubject
	if owner == "" {
		writeError(w, 503, "An owner is required")
		return
	}
	user, ok := app.cpUser(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	switch r.Method {
	case "POST":
		var req struct {
			Label string `json:"label"`
		}
		if readJSON(w, r, &req) != nil || strings.TrimSpace(req.Label) == "" || len(req.Label) > 80 {
			writeError(w, 400, "Enter an agent name")
			return
		}
		buf := make([]byte, 32)
		rand.Read(buf)
		token := base64.RawURLEncoding.EncodeToString(buf)
		hash := sha256.Sum256([]byte(token))
		if _, err := app.db.Exec(ctx, "insert into wb_episode_agents(id,user_id,label,digest) values($1,$2,$3,$4)", uuid.New(), user, req.Label, hash[:]); err != nil {
			app.serverError(w, err)
			return
		}
		writeJSON(w, 201, map[string]string{"token": token})
	case "DELETE":
		id, err := uuid.Parse(r.PathValue("agent"))
		if err != nil {
			writeError(w, 400, "Invalid key")
			return
		}
		if _, err = app.db.Exec(ctx, "delete from wb_episode_agents where user_id=$1 and id=$2", user, id); err != nil {
			app.serverError(w, err)
			return
		}
		w.WriteHeader(204)
	default:
		rows, err := app.db.Query(ctx, "select id,label from wb_episode_agents where user_id=$1 order by created_at desc", user)
		if err != nil {
			app.serverError(w, err)
			return
		}
		defer rows.Close()
		agents := []map[string]string{}
		for rows.Next() {
			var id uuid.UUID
			var label string
			if err = rows.Scan(&id, &label); err != nil {
				app.serverError(w, err)
				return
			}
			agents = append(agents, map[string]string{"id": id.String(), "label": label})
		}
		if err = rows.Err(); err != nil {
			app.serverError(w, err)
			return
		}
		writeJSON(w, 200, map[string]any{"agents": agents})
	}
}

func (app *application) episodePilot(w http.ResponseWriter, r *http.Request) {
	asset := r.PathValue("asset")
	key := "workbench/episodes/pilot/" + asset
	switch asset {
	case "pilot.json", "cover.jpg":
		data, err := (gcsObjectStore{app: app}).Get(r.Context(), key)
		if err != nil {
			app.serverError(w, err)
			return
		}
		if asset == "pilot.json" {
			w.Header().Set("Content-Type", "application/json")
		} else {
			w.Header().Set("Content-Type", "image/jpeg")
		}
		w.Write(data)
	case "pilot.mp3", "pilot.mp4":
		link, err := app.inspirationObjects().SignedGet(r.Context(), key, time.Now().Add(2*time.Hour))
		if err != nil {
			app.serverError(w, err)
			return
		}
		http.Redirect(w, r, link, 302)
	default:
		writeError(w, 404, "Unknown asset")
	}
}
