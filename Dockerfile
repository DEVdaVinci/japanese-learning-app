FROM nginxinc/nginx-unprivileged:stable-alpine
COPY index.html /usr/share/nginx/html/index.html
COPY audio/ /usr/share/nginx/html/audio/
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=4s CMD wget -q -O /dev/null http://127.0.0.1:8080/index.html || exit 1
