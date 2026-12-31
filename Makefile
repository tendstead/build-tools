.PHONY: deps fmt check-local check
deps:
	node --version
	npm exec --yes --package=prettier@3.10.2 -- prettier --version

fmt:
	npm exec --yes --package=prettier@3.10.2 -- prettier --single-quote --write actions/ghcr-release/*.mjs templates/*.mjs

check-local:
	node --test actions/ghcr-release/release.test.mjs
	node --test templates/create.test.mjs

check: check-local
