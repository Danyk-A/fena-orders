# One image, three roles (migrate / api / worker): the command decides which process runs.
# Build context is the repository root (npm workspaces share one lockfile).
FROM node:22-alpine AS build
RUN apk add --no-cache openssl
WORKDIR /app
COPY package.json package-lock.json ./
COPY backend/package.json backend/
COPY frontend/package.json frontend/
RUN npm ci -w backend --include-workspace-root=false
COPY backend backend
RUN npm run build -w backend

FROM node:22-alpine
RUN apk add --no-cache openssl
ENV NODE_ENV=production
WORKDIR /app
# node_modules includes the Prisma CLI, needed by the migrate job.
COPY --from=build /app/node_modules node_modules
COPY --from=build /app/package.json ./
COPY --from=build /app/backend backend
WORKDIR /app/backend
USER node
CMD ["node", "dist/src/api/server.js"]
