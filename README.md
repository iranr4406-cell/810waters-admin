# 810Waters Owner Console

A dark purple/neon frontend scaffold for the 810Waters server admin panel.

## Current state
- Responsive dashboard UI
- Disguise/undisguise preview (display label only)
- Player and rank management mockups
- Console preview
- No live Minehut connection or real authentication

## Security — read before enabling live controls
This repository is public. **Never commit Minehut passwords, API tokens, owner passwords, private keys, or other secrets.** GitHub Pages is static hosting and cannot securely protect credentials or execute server commands. The demo access code in the page is only a UI preview gate, not authentication.

To make this production-ready, add a trusted backend with:
1. Real owner authentication and server-side authorization on every action.
2. Secrets stored as backend environment variables, never in browser code.
3. A supported Minehut/server-control integration or a private server-side command bridge.
4. Audit logs, rate limits, input validation, and confirmation for destructive actions.
5. A display-only disguise implementation that does not alter the LuckPerms Owner permission group.

## Publish with GitHub Pages
1. Open repository Settings → Pages.
2. Under Build and deployment, choose **Deploy from a branch**.
3. Choose branch **main** and folder **/(root)**, then Save.
4. Wait for GitHub Pages to publish. The site URL will be shown on that page.

The UI is intentionally labeled preview-only until a secure backend is connected.
