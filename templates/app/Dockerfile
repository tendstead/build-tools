FROM node:26-alpine AS web
WORKDIR /work
COPY web/package*.json ./
RUN npm ci
COPY web/ ./
RUN npm run build
FROM golang:1.27.5 AS verify
WORKDIR /work
COPY go.* ./
RUN go mod download
COPY *.go ./
COPY --from=web /work/dist ./web/dist
RUN go vet ./... && go test -race ./... && CGO_ENABLED=0 go build -o /service .
FROM scratch
COPY --from=verify /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/
COPY --from=verify /service /service
COPY --from=web /work/dist /web/dist
USER 65532:65532
ENTRYPOINT ["/service"]
