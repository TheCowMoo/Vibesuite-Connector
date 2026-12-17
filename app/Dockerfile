FROM node:24-alpine AS build
WORKDIR /app
ENV NODE_OPTIONS="--max-old-space-size=3072"
COPY package.json package-lock.json* ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json* ./
RUN npm ci --omit=dev
COPY --from=build /app/dist ./dist
COPY public ./public
# Run as the image's unprivileged user: the app only reads its own files and talks to Redis.
USER node
EXPOSE 3000
CMD ["node", "dist/api/server.js"]
