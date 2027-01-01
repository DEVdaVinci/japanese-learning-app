# syntax=docker/dockerfile:1
FROM nginxinc/nginx-unprivileged:stable-alpine
# Keep app updates discoverable at stable URLs. Each location with a types
# block overrides only its own mapping. Other files retain nginx's defaults.
COPY <<'NGINX' /etc/nginx/conf.d/default.conf
server {
    listen 8080;
    root /usr/share/nginx/html;
    index index.html;
    add_header Cache-Control "no-cache" always;
    location = /app.webmanifest { types { application/manifest+json webmanifest; } }
    location = /sw.js { types { application/javascript js; } }
}
NGINX
# .dockerignore limits the context to the offline lesson and its public assets.
WORKDIR /usr/share/nginx/html
COPY . ./
RUN set -eu; \
    scripts=$(grep -oE 'src="[^"]+\.js"' index.html | cut -d '"' -f 2); \
    recordings=$(grep -oE 'audio/lesson/[a-zA-Z0-9_-]+\.mp3' course-audio.js); \
    vocabulary=$(grep -oE "['\"]ja[0-9]+['\"]" index.html | cut -c 2- | tr -d "'\""); \
    test -n "$scripts" && test -n "$recordings" && test -n "$vocabulary" || exit 1; \
    for file in index.html sw.js install.js app.webmanifest study.css icons/192.png icons/512.png course-audio.js $scripts $recordings; do \
        test -s "$file" || { echo "Missing offline asset: $file"; exit 1; }; \
    done; \
    for id in $vocabulary; do \
        test -s "audio/$id.mp3" || { echo "Missing vocabulary clip: $id"; exit 1; }; \
    done
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=4s CMD wget -q -O /dev/null http://127.0.0.1:8080/index.html || exit 1
