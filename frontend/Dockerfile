# Use official Nginx lightweight alpine image
FROM nginx:alpine

# Copy custom Nginx configuration file
COPY nginx.conf /etc/nginx/conf.d/default.conf

# Copy static frontend website files
COPY index.html style.css app.js /usr/share/nginx/html/

# Expose port 80 (default http)
EXPOSE 80

# Command to run nginx in foreground
CMD ["nginx", "-g", "daemon off;"]
