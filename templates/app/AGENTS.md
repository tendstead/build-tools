# __TITLE__

Reuse tendstead/ui and tendstead/backend. Add product-specific artwork,
permissions and synthetic tests before release. Track work in tendstead/Roadmap.
Run make check and inspect desktop and mobile layouts. Never include user data,
local infrastructure settings or runner configuration. Keep manual merge approval.
After creating the remote, run node dependabot/enroll.mjs __SLUG__ in a
trusted build-tools checkout. Only verified compatible Dependabot updates
may merge via the shared workflow after CI. All other changes require review.
