# Build stage
FROM node:20-alpine AS builder

WORKDIR /app

# Copy package files
COPY package*.json ./

# Install dependencies with legacy peer deps
RUN npm install --legacy-peer-deps

# Copy source code
COPY . .

# Build TypeScript code
RUN npm run build

# Production stage
FROM node:20-alpine

WORKDIR /app

# Copy package files
COPY package*.json ./

# Install production dependencies only with legacy peer deps
RUN npm install --production --legacy-peer-deps

# Copy built files from builder stage
COPY --from=builder /app/build ./build
COPY --from=builder /app/src/public ./src/public

# Expose the port your app runs on
EXPOSE 3000

# Start the application
CMD ["npm", "start"] 