#FROM node:22-alpine
#ENV NODE_ENV=production
#WORKDIR /app
#COPY package.json ./
#COPY server ./server
#COPY dist ./dist
#RUN mkdir -p /data && chown -R node:node /data /app
#USER node
#EXPOSE 8080
#HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1
#CMD ["node", "--disable-warning=ExperimentalWarning", "server/index.js"]


# --- Stage 1: Build Frontend & Backend ---
FROM node:22-alpine AS builder

WORKDIR /app

# Copy dependency manifests and install all dependencies (including devDependencies)
COPY package*.json ./
RUN npm install

# Copy full source code and build assets
COPY . .
RUN npm run build

# --- Stage 2: Production Runner ---
FROM node:22-alpine AS runner

ENV NODE_ENV=production
WORKDIR /app

# Copy production dependencies and built dist output from builder
COPY package*.json ./
RUN npm install --only=production

COPY --from=builder /app/dist ./dist
COPY --from=builder /app/server ./server

# Set permissions for node user
RUN mkdir -p /data && chown -R node:node /data /app

USER node
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:8080/healthcheck || exit 1

CMD ["node", "--disable-warning=ExperimentalWarning", "server/index.js"]
