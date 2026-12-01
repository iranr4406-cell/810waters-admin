# 810Waters Admin — secure bridge

This repository contains the GitHub Pages dashboard, a Node backend for Render, and the Paper plugin.

## Important deployment note
The dashboard is not live until the Render backend is deployed, its environment variables are configured, and the updated plugin JAR is installed on Minehut. Never commit passwords or bridge tokens.

## Render setup
1. Create a Render Web Service from this GitHub repository.
2. Set Root Directory to `backend`, Build Command `npm install`, Start Command `npm start`.
3. Set environment variables:
   - `OWNER_PASSWORD_HASH`: bcrypt hash of a new owner password (do not reuse a password posted in chat).
   - `JWT_SECRET`: long random secret.
   - `BRIDGE_TOKEN`: long random secret.
   - `ALLOWED_ORIGIN`: `https://iranr4406-cell.github.io`
4. In `index.html`, replace `https://YOUR-RENDER-SERVICE.onrender.com` with the actual Render service URL and commit.
5. In Minehut, install the newly built JAR, then edit `plugins/810WatersBridge/config.yml` with the Render URL and same BRIDGE_TOKEN, and restart.

Generate a bcrypt hash locally with Node: `node -e "require('bcryptjs').hash('YOUR_NEW_PASSWORD',12).then(console.log)"`.
Do not put the plain password in GitHub, Render build logs, screenshots, or chat.

## Supported website actions
Live status/player list, display disguise/restore, kick, ban/unban, and LuckPerms rank group changes. Rank group names must exist in LuckPerms. Arbitrary remote console is intentionally not exposed.
