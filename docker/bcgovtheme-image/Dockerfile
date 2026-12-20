# Layer 2: BC Gov theme on top of CRM base. No core overwrites, no shell rebuild.
# Prereq: extensions/bcgovTheme built (public/remoteEntry.js + public/assets/bcgov-theme.css)
#   yarn merge-angular-json && yarn build:extension bcgovTheme   (stock 8.10.4 checkout)
# Build context is repo root (see compose.local.yaml).
ARG BASE_IMAGE=suitecrm-base:8.10.4
FROM ${BASE_IMAGE}
USER root
# Entrypoint copies /opt/suitecrm/build-files over / on every start, so put the
# extension there (lands at /suitecrm/extensions/bcgovTheme) AND pre-copy built
# public assets so it works before any cache:warmup.
COPY extensions/bcgovTheme /opt/suitecrm/build-files/suitecrm/extensions/bcgovTheme
COPY extensions/bcgovTheme /suitecrm/extensions/bcgovTheme
COPY extensions/bcgovTheme/public /suitecrm/public/extensions/bcgovTheme
# Legacy classic-view sub-theme (BC Gov colours for legacy screens)
COPY docker/bcgovtheme-image/legacy-subtheme/public/legacy/custom /suitecrm/public/legacy/custom
COPY docker/bcgovtheme-image/legacy-subtheme/public/legacy/custom /opt/suitecrm/build-files/suitecrm/public/legacy/custom
RUN chgrp -R 0 /suitecrm /opt/suitecrm && chown -R 1001:0 /suitecrm /opt/suitecrm && chmod +x /suitecrm/bin/console
USER 1001:0
WORKDIR /suitecrm
EXPOSE 8181
