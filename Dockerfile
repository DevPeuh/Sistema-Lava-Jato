FROM node:24.16.0-bookworm-slim AS web
WORKDIR /build/web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

FROM mcr.microsoft.com/dotnet/sdk:10.0.403 AS api
WORKDIR /build
COPY global.json ./
COPY server/LavaJato.Api.csproj server/packages.lock.json server/
RUN dotnet restore server/LavaJato.Api.csproj --locked-mode
COPY server/ server/
RUN dotnet publish server/LavaJato.Api.csproj -c Release --no-restore -o /out /p:UseAppHost=false

FROM mcr.microsoft.com/dotnet/aspnet:10.0.14 AS runtime
WORKDIR /app
COPY --from=api /out/ ./
COPY --from=web /build/web/dist/ ./wwwroot/
ENV ASPNETCORE_ENVIRONMENT=Production ASPNETCORE_HTTP_PORTS=8080 DOTNET_EnableDiagnostics=0
USER $APP_UID
EXPOSE 8080
ENTRYPOINT ["dotnet", "LavaJato.Api.dll"]
