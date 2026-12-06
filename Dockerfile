FROM node:24-alpine AS frontend
WORKDIR /src/fe
COPY fe/package*.json ./
RUN npm ci --ignore-scripts
COPY fe/ ./
COPY be/src/types.ts /src/be/src/types.ts
RUN npm run build

FROM node:24-alpine AS backend-build
WORKDIR /app
COPY be/package*.json ./
RUN npm ci --ignore-scripts
COPY be/ ./
RUN npm run build && npm prune --omit=dev --ignore-scripts

FROM node:24-alpine AS backend
WORKDIR /app
COPY --from=backend-build /app/dist ./dist
COPY --from=backend-build /app/node_modules ./node_modules
ENV NODE_ENV=production
USER node
EXPOSE 4000
CMD ["node", "dist/index.js"]

FROM nginx:stable-alpine AS frontend-server
COPY --from=frontend /src/fe/dist /usr/share/nginx/html
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
