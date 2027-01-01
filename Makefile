.PHONY: deps fmt check-local check
deps:
	node --version
	npm exec --yes --package=prettier@3.10.3 -- prettier --version

fmt:
	npm exec --yes --package=prettier@3.10.3 -- prettier --single-quote --write actions/ghcr-release/*.mjs

check-local:
	node --test dependabot/*.test.mjs
	node dependabot/policy.mjs check . build-tools Checks local
	node --test actions/ghcr-release/release.test.mjs
	node --test scripts/create.test.mjs

check: check-local
