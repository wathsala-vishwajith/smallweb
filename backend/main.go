package main

import (
	"context"
	"encoding/xml"
	"errors"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
)

const (
	kagiFeedURL = "https://kagi.com/api/v1/smallweb/feed/"
)

type atomFeed struct {
	XMLName xml.Name    `xml:"feed"`
	Updated string      `xml:"updated"`
	Entries []atomEntry `xml:"entry"`
}

type atomEntry struct {
	ID        string   `xml:"id"`
	Title     atomText `xml:"title"`
	Updated   string   `xml:"updated"`
	Published string   `xml:"published"`
	Summary   atomText `xml:"summary"`
	Links     []atomLink `xml:"link"`
}

type atomText struct {
	Value string `xml:",chardata"`
}

type atomLink struct {
	Href string `xml:"href,attr"`
}

type feedEntry struct {
	ID          string `json:"id"`
	Title       string `json:"title"`
	Link        string `json:"link"`
	UpdatedAt   string `json:"updatedAt"`
	PublishedAt string `json:"publishedAt"`
	Summary     string `json:"summary"`
}

type feedResponse struct {
	SourceURL string      `json:"sourceUrl"`
	UpdatedAt string      `json:"updatedAt"`
	Entries   []feedEntry `json:"entries"`
}

func main() {
	router := gin.Default()

	router.GET("/api/health", func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{"ok": true})
	})

	router.GET("/api/smallweb/feed", handleFeed)

	staticDir := findStaticDir()
	router.Static("/assets", filepath.Join(staticDir, "assets"))
	router.NoRoute(func(c *gin.Context) {
		if strings.HasPrefix(c.Request.URL.Path, "/api/") {
			c.JSON(http.StatusNotFound, gin.H{"error": "not_found"})
			return
		}

		c.File(filepath.Join(staticDir, "index.html"))
	})

	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}

	if err := router.Run(":" + port); err != nil {
		panic(err)
	}
}

func handleFeed(c *gin.Context) {
	entries, updated, err := fetchFeed(c.Request.Context())
	if err != nil {
		c.JSON(http.StatusBadGateway, gin.H{
			"error":   "feed_fetch_failed",
			"message": err.Error(),
		})
		return
	}

	c.JSON(http.StatusOK, feedResponse{
		SourceURL: kagiFeedURL,
		UpdatedAt: updated,
		Entries:   entries,
	})
}

func fetchFeed(ctx context.Context) ([]feedEntry, string, error) {
	client := &http.Client{Timeout: 15 * time.Second}

	req, err := http.NewRequest(http.MethodGet, kagiFeedURL, nil)
	if err != nil {
		return nil, "", err
	}
	req = req.WithContext(ctx)
	req.Header.Set("User-Agent", "smallweb-backend/1.0")

	resp, err := client.Do(req)
	if err != nil {
		return nil, "", err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return nil, "", errors.New("upstream returned non-200 status")
	}

	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, "", err
	}

	var parsed atomFeed
	if err := xml.Unmarshal(body, &parsed); err != nil {
		return nil, "", err
	}

	entries := make([]feedEntry, 0, len(parsed.Entries))
	for _, item := range parsed.Entries {
		link := item.ID
		if len(item.Links) > 0 && strings.TrimSpace(item.Links[0].Href) != "" {
			link = strings.TrimSpace(item.Links[0].Href)
		}
		if link == "" {
			link = "#"
		}

		title := strings.TrimSpace(item.Title.Value)
		if title == "" {
			title = "Untitled"
		}

		id := strings.TrimSpace(item.ID)
		if id == "" {
			id = link
		}

		entries = append(entries, feedEntry{
			ID:          id,
			Title:       title,
			Link:        link,
			UpdatedAt:   strings.TrimSpace(item.Updated),
			PublishedAt: strings.TrimSpace(item.Published),
			Summary:     strings.TrimSpace(item.Summary.Value),
		})
	}

	return entries, strings.TrimSpace(parsed.Updated), nil
}

func findStaticDir() string {
	custom := strings.TrimSpace(os.Getenv("STATIC_DIR"))
	if custom != "" {
		return custom
	}

	candidates := []string{
		"frontend/dist",
		"./frontend/dist",
		"../frontend/dist",
		"dist",
		"./dist",
		"../dist",
	}

	for _, candidate := range candidates {
		indexPath := filepath.Join(candidate, "index.html")
		if _, err := os.Stat(indexPath); err == nil {
			return candidate
		}
	}

	return "dist"
}
