package main

import (
	"context"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/tendstead/backend/health"
	"github.com/tendstead/backend/logging"
	"github.com/tendstead/backend/metrics"
)

func main() {
	log := logging.New(os.Stdout, "__SLUG__", os.Getenv("VERSION"), slog.LevelInfo)
	slog.SetDefault(log)
	if err := run(); err != nil {
		log.Error("Service stopped unexpectedly", "event.name", "service.failed")
		os.Exit(1)
	}
}

func run() error {
	ctx, cancel := signal.NotifyContext(context.Background(), syscall.SIGTERM, os.Interrupt)
	defer cancel()
	pool, err := pgxpool.New(ctx, os.Getenv("DATABASE_URL"))
	if err != nil {
		return err
	}
	defer pool.Close()
	mux := routes(pool.Ping)
	addr := os.Getenv("LISTEN_ADDR")
	if addr == "" {
		addr = "127.0.0.1:8080"
	}
	srv := &http.Server{Addr: addr, Handler: mux, ReadHeaderTimeout: 5 * time.Second, IdleTimeout: time.Minute}
	stop := metrics.Attach(srv, os.Getenv("TENDSTEAD_METRICS_ADDR"))
	defer stop()
	done := make(chan error, 1)
	go func() { done <- srv.ListenAndServe() }()
	select {
	case err := <-done:
		return err
	case <-ctx.Done():
		shutdown, end := context.WithTimeout(context.Background(), 10*time.Second)
		defer end()
		return srv.Shutdown(shutdown)
	}
}

func routes(ping func(context.Context) error) http.Handler {
	mux := http.NewServeMux()
	mux.Handle("GET /healthz", health.Handler(0, nil))
	mux.Handle("GET /readyz", health.Handler(2*time.Second, ping))
	mux.Handle("GET /", http.FileServer(http.Dir("web/dist")))
	return mux
}
