# Use official Node.js lightweight image
FROM node:18-alpine

# Set working directory inside container
WORKDIR /app

# Copy package.json first for better caching of dependencies
COPY package.json ./

# Install dependencies (production only to keep size minimal)
RUN npm install --only=production

# Copy application files
COPY . .

# Exposes the backend port
EXPOSE 5000

# Set environment variable for execution mode
ENV NODE_ENV=production

# Command to run the application
CMD ["npm", "start"]
