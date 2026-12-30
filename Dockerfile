FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production PORT=4189 ADRESSE=0.0.0.0 ABLAGE=/speicher
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY src ./src
COPY web ./web
COPY daten ./daten
COPY bilder ./bilder
RUN mkdir -p /speicher && chown node:node /speicher
USER node
VOLUME /speicher
EXPOSE 4189
HEALTHCHECK --interval=60s --timeout=5s CMD ["node", "-e", "fetch('http://127.0.0.1:4189/manifest.webmanifest').then(a=>process.exit(a.ok?0:1),()=>process.exit(1))"]
CMD ["node", "src/server.ts"]
