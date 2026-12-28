package main

import (
	"bytes"
	"context"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
)

// Keep model text outside the FFmpeg filter syntax, including drawtext expansion.
func renderEpisodeVideo(ctx context.Context, e episode, mp3 []byte) ([]byte, error) {
	dir, err := os.MkdirTemp("", "frequency-")
	if err != nil {
		return nil, err
	}
	defer os.RemoveAll(dir)
	caption := func(file, text string, width, lines int) error {
		runes := []rune(strings.Join(strings.Fields(text), " "))
		var out []string
		for len(runes) > 0 && len(out) < lines {
			n := min(len(runes), width)
			if n < len(runes) {
				for n > 0 && runes[n] != ' ' {
					n--
				}
				if n == 0 {
					n = width
				}
				if len(out) == lines-1 {
					out = append(out, string(runes[:n])+"…")
					break
				}
			}
			out = append(out, string(runes[:n]))
			runes = []rune(strings.TrimSpace(string(runes[n:])))
		}
		return os.WriteFile(filepath.Join(dir, file), []byte(strings.Join(out, "\n")), 0600)
	}
	if err = caption("title", e.Title, 25, 3); err != nil {
		return nil, err
	}
	const font = "drawtext=fontfile=/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf:expansion=none:x=105:"
	filters := []string{
		"drawbox=x=0:y=0:w=30:h=720:color=0x244cf2:t=fill",
		font + "text=FREQUENCY:fontsize=29:y=85:fontcolor=0x92aeff",
		font + "textfile=title:fontsize=64:y=175:fontcolor=white:line_spacing=14",
	}
	for i, c := range e.Chapters {
		file := fmt.Sprintf("chapter%d", i)
		if err = caption(file, fmt.Sprintf("%02d   %s", i+1, c.Title), 42, 2); err != nil {
			return nil, err
		}
		end := e.Duration
		if i+1 < len(e.Chapters) {
			end = e.Chapters[i+1].Start
		}
		filters = append(filters, fmt.Sprintf("%stextfile=%s:fontsize=33:y=478:fontcolor=0xe0e7ff:line_spacing=8:enable='gte(t,%f)*lt(t,%f)'", font, file, c.Start, end))
		x := 105 + int(1070*c.Start/e.Duration)
		width := max(1, int(1070*(end-c.Start)/e.Duration)-5)
		bar := fmt.Sprintf("drawbox=x=%d:y=610:w=%d:h=9:t=fill:color=", x, width)
		filters = append(filters, bar+"0x383b51", bar+fmt.Sprintf("0x668aff:enable='gte(t,%f)'", c.Start))
	}
	cmd := exec.CommandContext(ctx, "ffmpeg", "-v", "error", "-nostdin", "-f", "lavfi", "-i", "color=c=0x101525:s=1280x720:r=5", "-i", "pipe:0", "-vf", strings.Join(filters, ","), "-shortest", "-c:v", "libx264", "-threads", "2", "-preset", "veryfast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", "episode.mp4")
	cmd.Dir = dir
	cmd.Stdin = bytes.NewReader(mp3)
	if err = cmd.Run(); err != nil {
		return nil, err
	}
	return os.ReadFile(filepath.Join(dir, "episode.mp4"))
}
