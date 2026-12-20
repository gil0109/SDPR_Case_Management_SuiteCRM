# Layer 3: Advocase on top of BC Gov theme image. Build context is repo root.
ARG BASE_IMAGE=suitecrm-bcgov:8.10.4
FROM ${BASE_IMAGE}
USER root
COPY extensions/advocaseExt /opt/suitecrm/build-files/suitecrm/extensions/advocaseExt
COPY extensions/advocaseExt /suitecrm/extensions/advocaseExt
COPY extensions/advocaseExt/public /suitecrm/public/extensions/advocaseExt
# Advocase legacy custom/ (fields, layouts, language) - additive only
COPY docker/advocase-image/custom/public/legacy/custom /suitecrm/public/legacy/custom
COPY docker/advocase-image/custom/public/legacy/custom /opt/suitecrm/build-files/suitecrm/public/legacy/custom
# Explicit patch list only (see PATCH-LIST.md)
COPY docker/advocase-image/patches/ /tmp/patches/
RUN cp -r /tmp/patches/. /suitecrm/ && rm -rf /tmp/patches
RUN chgrp -R 0 /suitecrm /opt/suitecrm && chown -R 1001:0 /suitecrm /opt/suitecrm && chmod +x /suitecrm/bin/console
USER 1001:0
WORKDIR /suitecrm
EXPOSE 8181
