.PHONY: deps check check-local
deps:
	go mod download
	npm --prefix web ci
check-local:
	go vet ./...
	go test -race ./...
	npm --prefix web run build
check:
	docker build --target verify .
