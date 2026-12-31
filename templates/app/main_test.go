package main

import (
	"context"
	"errors"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestPublicRoutes(t *testing.T) {
	mux := routes(func(context.Context) error { return errors.New("private") })
	for path, want := range map[string]int{"/healthz": 200, "/readyz": 503, "/metrics": 404} {
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequest("GET", path, nil))
		if w.Code != want || strings.Contains(w.Body.String(), "private") {
			t.Errorf("%s returned %d", path, w.Code)
		}
	}
}
