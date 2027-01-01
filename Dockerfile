# One image: the built client in the .NET server's wwwroot.

FROM node:22-slim AS client
WORKDIR /src
COPY package.json package-lock.json ./
COPY client/package.json client/
COPY tools/api-types/package.json tools/api-types/
RUN npm ci --ignore-scripts
COPY client/ client/
RUN npm run build

FROM mcr.microsoft.com/dotnet/sdk:10.0 AS server
WORKDIR /src
COPY server-dotnet/src/Makron.Api/Makron.Api.csproj ./
RUN dotnet restore
COPY server-dotnet/src/Makron.Api/ ./
RUN dotnet publish -c Release --no-restore -o /out

FROM mcr.microsoft.com/dotnet/aspnet:10.0
# As process 1, a .NET program that crashes does not exit: it spins, and the container looks up.
RUN apt-get update && apt-get install -y --no-install-recommends tini && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=server /out ./
COPY --from=client /src/client/dist ./wwwroot
ENV ASPNETCORE_HTTP_PORTS=8080
EXPOSE 8080
USER app
ENTRYPOINT ["tini", "--", "dotnet", "Makron.Api.dll"]
