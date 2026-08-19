# Frontend PointagePro - Nginx sert le build Vite
FROM nginx:alpine
COPY dist/ /usr/share/nginx/html/
COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 8080
