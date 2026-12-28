FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
ARG ENABLE_METRICS=0
ENV VITE_ENABLE_METRICS=$ENABLE_METRICS
RUN npm run build

FROM nginx:1.27-alpine
RUN apk add --no-cache nodejs su-exec && mkdir /run/site-auth && chown nginx /run/site-auth
COPY --from=build /app/node_modules/jose /app/node_modules/jose
COPY package.json /app/
COPY server /app/server
COPY src/lib/oidc-config.js /app/src/lib/
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx/metrics.conf.template /etc/nginx/site-templates/metrics.conf.template
COPY nginx/default.conf.template /etc/nginx/site-templates/default.conf.template
COPY nginx/oidc.conf /etc/nginx/oidc.conf
COPY nginx/legacy-redirects.conf /etc/nginx/legacy-redirects.conf
COPY nginx/start-site.sh /usr/local/bin/start-site.sh
RUN chmod +x /usr/local/bin/start-site.sh && chmod -R a+rX /app
EXPOSE 80
CMD ["/usr/local/bin/start-site.sh"]
