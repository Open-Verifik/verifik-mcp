FROM node:22-alpine AS builder

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY scripts ./scripts
COPY ui-src ./ui-src
RUN npm run build:ui && npm run build:workbench

FROM node:22-alpine AS runtime

WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY http.js server.js server.json ./
COPY lib ./lib
COPY data ./data
COPY docs ./docs
COPY skills ./skills
COPY --from=builder /app/lib/ui/vehicle-report.html /app/lib/ui/workbench.html ./lib/ui/

USER node
EXPOSE 8080
ENV PORT=8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8080)+'/healthz').then((response)=>process.exit(response.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "http.js"]
