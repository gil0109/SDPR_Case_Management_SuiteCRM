# ---- Stage 1: build the bcgovTheme extension from source -------------------
# No host Node/Yarn needed: the extension is compiled here, inside Docker,
# against a stock SuiteCRM-Core checkout of the matching version (the same
# commands scripts/build-extensions.sh runs on a workstation). Only the
# built extension is copied into the final image; Node/Yarn never ship.
ARG SUITECRM_VERSION=8.10.4
ARG BASE_IMAGE=suitecrm-base:8.10.4
FROM node:22-bookworm AS ext-builder
ARG SUITECRM_VERSION
RUN corepack enable
WORKDIR /build
RUN git clone --branch "v${SUITECRM_VERSION}" --depth 1 \
      https://github.com/salesagility/SuiteCRM-Core.git suitecrm-src
WORKDIR /build/suitecrm-src
# Install first (cached layer): extension source changes below do not
# redo the dependency install. Yarn version is pinned by the stock
# package.json "packageManager" field (yarn@4.10.3) via Corepack.
RUN --mount=type=cache,target=/root/.cache/node/corepack \
    --mount=type=cache,target=/root/.yarn/berry/cache \
    yarn install --immutable
COPY extensions/bcgovTheme extensions/bcgovTheme
RUN yarn merge-angular-json \
 && yarn build:extension bcgovTheme \
 && test -f extensions/bcgovTheme/public/remoteEntry.js \
 && test -f extensions/bcgovTheme/public/assets/bcgov-theme.css
# Assemble source + built public/ as one folder for the final stage.
RUN mkdir -p /out && cp -r extensions/bcgovTheme /out/bcgovTheme

# ---- Stage 2: BC Gov theme on top of CRM base ---------------------------------------------------
# No core overwrites, no shell rebuild. Build context is repo root
# (see compose.local.yaml).
FROM ${BASE_IMAGE}
USER root
# Entrypoint copies /opt/suitecrm/build-files over / on every start, so put the
# extension there (lands at /suitecrm/extensions/bcgovTheme) AND pre-copy built
# public assets so it works before any cache:warmup.
COPY --from=ext-builder /out/bcgovTheme /opt/suitecrm/build-files/suitecrm/extensions/bcgovTheme
COPY --from=ext-builder /out/bcgovTheme /suitecrm/extensions/bcgovTheme
COPY --from=ext-builder /out/bcgovTheme/public /suitecrm/public/extensions/bcgovTheme
# Legacy classic-view sub-theme (BC Gov colours for legacy screens)
COPY docker/bcgovtheme-image/legacy-subtheme/public/legacy/custom /suitecrm/public/legacy/custom
COPY docker/bcgovtheme-image/legacy-subtheme/public/legacy/custom /opt/suitecrm/build-files/suitecrm/public/legacy/custom
# OpenShift runs an arbitrary UID with group 0: group must be able to
# write, or the entrypoint copy of build-files fails Permission denied.
RUN chgrp -R 0 /suitecrm /opt/suitecrm && chown -R 1001:0 /suitecrm /opt/suitecrm && chmod -R g+rwX /suitecrm /opt/suitecrm && chmod +x /suitecrm/bin/console
USER 1001:0
WORKDIR /suitecrm
EXPOSE 8181
