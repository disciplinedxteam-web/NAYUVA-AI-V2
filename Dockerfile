# Runs the app (or its tests) with nothing installed on the host but Docker.
FROM node:22-slim
WORKDIR /app
# The project's lockfile is Bun's, so Bun installs exactly the versions the team tested with.
RUN npm install -g bun@1
COPY package.json bun.lock bunfig.toml ./
RUN bun install --frozen-lockfile
COPY . .
EXPOSE 8080
CMD ["npx", "vite", "dev", "--host", "0.0.0.0", "--port", "8080"]
