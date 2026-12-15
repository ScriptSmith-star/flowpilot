# FlowPilot needs a LONG-RUNNING Node host: runs execute in-process after the HTTP response is sent.
FROM node:22-alpine AS deps
WORKDIR /app
COPY package*.json ./
RUN npm ci

FROM node:22-alpine AS build
WORKDIR /app
ARG MARKETLENS_URL=http://127.0.0.1:8051
ARG NORTHSTAR_URL=http://127.0.0.1:8052
ENV MARKETLENS_URL=$MARKETLENS_URL NORTHSTAR_URL=$NORTHSTAR_URL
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
