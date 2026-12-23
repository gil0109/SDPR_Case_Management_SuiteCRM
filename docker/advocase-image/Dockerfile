# ---- Stage 1: build the advocaseExt extension from source -------------------
# No host Node/Yarn needed: the extension is compiled here, inside Docker,
# against a stock SuiteCRM-Core checkout of the matching version (the same
# commands scripts/build-extensions.sh runs on a workstation). Only the
# built extension is copied into the final image; Node/Yarn never ship.
ARG SUITECRM_VERSION=8.10.4
ARG BASE_IMAGE=suitecrm-bcgov:8.10.4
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
COPY extensions/advocaseExt extensions/advocaseExt
RUN yarn merge-angular-json \
 && yarn build:extension advocaseExt \
 && test -f extensions/advocaseExt/public/remoteEntry.js
# Assemble source + built public/ as one folder for the final stage.
RUN mkdir -p /out && cp -r extensions/advocaseExt /out/advocaseExt

# ---- Stage 2: Advocase on top of BC Gov theme image ---------------------------------------------------
# Build context is repo root (see compose.local.yaml).
FROM ${BASE_IMAGE}
USER root
COPY --from=ext-builder /out/advocaseExt /opt/suitecrm/build-files/suitecrm/extensions/advocaseExt
COPY --from=ext-builder /out/advocaseExt /suitecrm/extensions/advocaseExt
COPY --from=ext-builder /out/advocaseExt/public /suitecrm/public/extensions/advocaseExt
# Advocase legacy custom/ (fields, layouts, language) - additive only
COPY docker/advocase-image/custom/public/legacy/custom /suitecrm/public/legacy/custom
COPY docker/advocase-image/custom/public/legacy/custom /opt/suitecrm/build-files/suitecrm/public/legacy/custom
# Explicit patch list only (see PATCH-LIST.md)
COPY docker/advocase-image/patches/ /tmp/patches/
RUN cp -r /tmp/patches/. /suitecrm/ && rm -rf /tmp/patches
# OpenShift runs an arbitrary UID with group 0: group must be able to
# write, or the entrypoint copy of build-files fails Permission denied.
RUN chgrp -R 0 /suitecrm /opt/suitecrm && chown -R 1001:0 /suitecrm /opt/suitecrm && chmod -R g+rwX /suitecrm /opt/suitecrm && chmod +x /suitecrm/bin/console
USER 1001:0
WORKDIR /suitecrm
EXPOSE 8181
