FROM node:24-alpine
WORKDIR /app
COPY plexmetaforge-provider.mjs .
USER node
EXPOSE 8787
ENV PORT=8787 HOST=0.0.0.0
CMD ["node", "plexmetaforge-provider.mjs"]
