FROM node:22-alpine AS builder
WORKDIR /app
ARG VITE_API_URL=/api
ARG VITE_PRIMEUI_LICENSE=""
ENV VITE_API_URL=${VITE_API_URL}
ENV VITE_PRIMEUI_LICENSE=${VITE_PRIMEUI_LICENSE}
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -q --spider http://127.0.0.1/healthz || exit 1
CMD ["nginx", "-g", "daemon off;"]
