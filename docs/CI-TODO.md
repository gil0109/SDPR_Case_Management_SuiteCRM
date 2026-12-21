# TODO: GitHub CI build update (3-layer structure)

Reminder added 2026-12-20. Owner: TBD (not Karim).

The advocase CI build will fail until workflows are updated for the
three-layer build merged in `aa2ddba2` / `b5c32792`:

- Old: `reusable-build-dockerfile.yaml` builds `docker/advocase-image`
  with folder context.
- New: Docker layers in order with repo-root context for bcgov/advocase:
  `suitecrm-base:8.10.4` -> `suitecrm-bcgov:8.10.4` -> `suitecrm-advocase:8.10.4`
  (`BASE_IMAGE` build arg per layer). No separate extension build step:
  each Dockerfile compiles its extension in a Node builder stage
  (downloads stock SuiteCRM-Core v8.10.4 + Yarn dependencies, so the CI
  job needs outbound network or a registry/GitHub proxy/mirror).
- Keep existing Artifactory repository, image names/tags
  (`bc-gov-advocase:<env|latest>`), OpenShift import/rollout behaviour.
- Decide: push intermediate base/bcgov images to Artifactory or keep local
  to the CI job; delete old reusable workflow after first green deploy.
- Local builds do NOT push to Artifactory; CI is the only publisher.

Prepared workflow drafts and apply notes were produced 2026-12-20
(reusable-build-3layer + ci-build-3layer validation workflow);
ask Karim/Dude for them, or rewrite from the points above.
See README.md (three-layer quick start) and docs/ARCHITECTURE.md.
