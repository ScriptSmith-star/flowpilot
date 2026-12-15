# FlowPilot needs a LONG-RUNNING Node host: runs execute in-process after the HTTP response is sent.
FROM node:22-alpine AS deps
WORKDIR /app
COPY package*.json ./
RUN npm ci

FROM node:22-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=3000
COPY --from=build /app ./
EXPOSE 3000
# push the schema (idempotent), then start. The server seeds an empty database on boot.
CMD ["sh", "-c", "npx drizzle-kit push --force && npm run start"]
