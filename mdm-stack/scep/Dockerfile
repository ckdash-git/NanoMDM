FROM golang:1.21-alpine AS builder

RUN apk add --no-cache git make

WORKDIR /build
RUN git clone https://github.com/micromdm/scep.git .
RUN CGO_ENABLED=0 go build -o scepserver ./cmd/scepserver

FROM alpine:latest
RUN apk add --no-cache ca-certificates
COPY --from=builder /build/scepserver /usr/local/bin/scepserver

WORKDIR /depot
VOLUME ["/depot"]

EXPOSE 8080

ENTRYPOINT ["scepserver"]
