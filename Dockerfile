FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --chown=node:node server ./server
COPY --chown=node:node database ./database
COPY --from=build --chown=node:node /app/dist ./dist
# La app escribe uploads/ y .qa-mail/ en el directorio de trabajo; se crean con dueño node
# para que los volúmenes nombrados (compose) hereden ese dueño.
RUN mkdir uploads .qa-mail && chown node:node uploads .qa-mail
USER node
EXPOSE 3001
CMD ["node", "server/index.js"]
