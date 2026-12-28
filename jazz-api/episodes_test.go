package main

import (
	"bytes"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"testing"

	"golang.org/x/oauth2"
)

type episodeStub func(*http.Request) (*http.Response, error)

func (f episodeStub) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func TestEpisodePeaks(t *testing.T) {
	if peaks := episodePeaks([]byte{0, 128, 1, 0}); peaks[0] != 32768 || peaks[110] != 1 {
		t.Fatal(peaks)
	}
}

func TestEpisodeProduction(t *testing.T) {
	h := newWBHarness(t, func(c *wbConfig) { c.OwnerSubject = "owner" })
	token := strings.Repeat("q", 36)
	t.Setenv("EPISODE_SUBMIT_SHA256", fmt.Sprintf("%x", sha256.Sum256([]byte(token))))
	h.app.tokenSource = oauth2.StaticTokenSource(&oauth2.Token{AccessToken: "test"})
	cite := true
	h.app.wb.episodeHTTP = &http.Client{Transport: episodeStub(func(req *http.Request) (*http.Response, error) {
		var result any
		switch req.URL.Host {
		case "api.anthropic.com":
			var input map[string]any
			json.NewDecoder(req.Body).Decode(&input)
			part := map[string]any{"type": "text", "text": "notes"}
			if input["tools"] != nil {
				if input["output_config"] != nil {
					t.Error("research requires citations, not structured output")
				}
				if cite {
					part["citations"] = []episodeSource{{"A", "https://one.test/"}, {"B", "https://two.test/"}, {"bad", "javascript:alert(0)"}}
				}
			} else if strings.HasPrefix(input["system"].(string), "Complete chapter 2") {
				if input["output_config"] != nil {
					t.Error("repair should be plain narration")
				}
				part["text"] = strings.Repeat("repaired ", 190)
			} else {
				config, ok := input["output_config"].(map[string]any)
				if !ok || config["format"].(map[string]any)["type"] != "json_schema" {
					t.Error("missing script schema")
				}
				chapter := episodeChapter{Title: "Origins", Text: strings.Repeat("word ", 190)}
				data, _ := json.Marshal(map[string]any{"title": "Title", "summary": "Summary", "chapter1": chapter, "chapter2": episodeChapter{Title: "Second"}, "chapter3": chapter, "chapter4": chapter})
				part["text"] = string(data)
			}
			result = map[string]any{"stop_reason": "end_turn", "content": []any{part}, "usage": map[string]any{"output_tokens": 210}}
		case "texttospeech.googleapis.com":
			result = map[string]any{"audioContent": emberDeviceWAV(make([]byte, 32000))}
		default:
			t.Errorf("unexpected host %s", req.URL.Host)
		}
		data, _ := json.Marshal(result)
		return &http.Response{StatusCode: 200, Body: io.NopCloser(bytes.NewReader(data))}, nil
	})}
	brief := episodeBrief{Topic: "Test", Minutes: 5, Video: true}
	machine := map[string]string{"X-Jazz-Gateway-Key": "", "X-Jazz-User": "", "Authorization": "Bearer wrong"}
	if code, _ := h.do("POST", episodesPath, brief, machine); code != 401 {
		t.Fatal(code)
	}
	machine["Authorization"] = "Bearer " + token
	if code, _ := h.do("GET", episodesPath, nil, machine); code != 401 {
		t.Fatal(code)
	}
	key := h.call("POST", episodesPath+"/agents", map[string]string{"label": "Claude"}, 201)
	k := map[string]string{"X-Jazz-Gateway-Key": "", "X-Jazz-User": "", "Authorization": "Bearer " + key["token"].(string)}
	if code, _ := h.do("POST", episodesPath, episodeBrief{}, k); code != 400 {
		t.Fatal(code)
	}
	if code, _ := h.do("POST", episodesPath+"/agents", brief, k); code != 401 {
		t.Fatal(code)
	}
	a := h.call("GET", episodesPath+"/agents", nil, 200)["agents"].([]any)[0].(map[string]any)
	h.call("DELETE", episodesPath+"/agents/"+a["id"].(string), nil, 204)
	if code, _ := h.do("POST", episodesPath, brief, k); code != 401 {
		t.Fatal(code)
	}
	h.call("POST", episodesPath, episodeBrief{Topic: "Test", Minutes: 60}, 400)
	code, out := h.do("POST", episodesPath, brief, machine)
	if code != 202 {
		t.Fatal(code, out)
	}
	h.app.wb.runs.Wait()
	id := out["id"].(string)
	check := func(status string) {
		t.Helper()
		res, err := http.NewRequest("GET", h.server.URL+episodesPath, nil)
		if err != nil {
			t.Fatal(err)
		}
		res.Header.Set("X-Jazz-Gateway-Key", "gateway")
		res.Header.Set("X-Jazz-User", "owner")
		r, err := http.DefaultClient.Do(res)
		if err != nil {
			t.Fatal(err)
		}
		defer r.Body.Close()
		var list []struct {
			Status  string
			Episode episode
			Problem string
		}
		if err = json.NewDecoder(r.Body).Decode(&list); err != nil || len(list) == 0 || list[0].Status != status {
			t.Fatalf("library %v %v", list, err)
		}
		if status == "ready" && (!strings.HasPrefix(list[0].Episode.Chapters[1].Text, "repaired ") || !list[0].Episode.Video || len(list[0].Episode.Sources) != 2 || list[0].Episode.Duration != 6 || list[0].Episode.Chapters[1].Start != 1.5) {
			t.Fatal("bad episode")
		}
	}
	check("ready")
	h.call("GET", episodesPath+"/audio/"+id, nil, 302)
	cite = false
	h.call("POST", episodesPath, brief, 202)
	h.app.wb.runs.Wait()
	check("failed")
}

func TestEpisodeChapterCount(t *testing.T) {
	for _, minutes := range []int{5, 7, 10, 15, 20} {
		count := (minutes+1)/2 + 1
		required := episodeFormat(count)["schema"].(map[string]any)["required"].([]string)
		if len(required) != count+2 {
			t.Fatal(required)
		}
		doc := map[string]any{"title": "Episode", "summary": "Summary"}
		for i := 1; i <= count; i++ {
			doc[fmt.Sprintf("chapter%d", i)] = map[string]string{"title": fmt.Sprint(i), "text": "A paragraph."}
		}
		var e episode
		raw, _ := json.Marshal(doc)
		if err := parseEpisodeScript(string(raw), count, &e); err != nil || e.Chapters[count-1].Title != fmt.Sprint(count) {
			t.Fatal(err)
		}
		delete(doc, "chapter2")
		raw, _ = json.Marshal(doc)
		if parseEpisodeScript(string(raw), count, &e) == nil {
			t.Fatal("missing chapter accepted")
		}
	}
}
