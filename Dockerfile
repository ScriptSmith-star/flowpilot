# FlowPilot needs a LONG-RUNNING Node host: runs execute in-process after the HTTP response is sent.
FROM node:24-alpine AS deps
WORKDIR /app
COPY package*.json ./
RUN npm ci

FROM node:24-alpine AS build
WORKDIR /app
ARG MARKETLENS_URL=http://127.0.0.1:8051
ARG NORTHSTAR_URL=http://127.0.0.1:8052
ENV MARKETLENS_URL=$MARKETLENS_URL NORTHSTAR_URL=$NORTHSTAR_URL
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=3000
COPY --from=build --chown=node:node /app ./
USER node
EXPOSE 3000
# Apply the explicit, data-preserving SQL migration before starting the server.
CMD ["sh", "-c", "npm run db:migrate && npm run start"]
