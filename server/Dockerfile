# API de Mi Colección PS3. Al arrancar aplica las migraciones pendientes.
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
# sin scripts de instalación: solo los usan esbuild y Postgres embebido, que son de desarrollo
RUN npm ci --ignore-scripts
COPY tsconfig.json tsconfig.build.json nest-cli.json ./
COPY src ./src
RUN npx nest build && npm prune --omit=dev --ignore-scripts

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=3000
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY drizzle ./drizzle
COPY package.json ./
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD wget -qO- http://127.0.0.1:3000/salud || exit 1
CMD ["node", "dist/main.js"]
