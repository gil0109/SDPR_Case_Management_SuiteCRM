# TODO: GitHub CI build update (3-layer structure)

Reminder added 2026-12-20. Owner: TBD (not Karim).

The advocase CI build will fail until workflows are updated for the
three-layer build merged in `aa2ddba2` / `b5c32792`:

- Old: `reusable-build-dockerfile.yaml` builds `docker/advocase-image`
  with folder context.
- New: extensions must be built first (Node 22, Corepack Yarn 4.10.3,
  stock SuiteCRM-Core v8.10.4 checkout, `scripts/build-extensions.sh`),
  then Docker layers in order with repo-root context for bcgov/advocase:
  `suitecrm-base:8.10.4` -> `suitecrm-bcgov:8.10.4` -> `suitecrm-advocase:8.10.4`
  (`BASE_IMAGE` build arg per layer).
- Keep existing Artifactory repository, image names/tags
  (`bc-gov-advocase:<env|latest>`), OpenShift import/rollout behaviour.
- Decide: push intermediate base/bcgov images to Artifactory or keep local
  to the CI job; delete old reusable workflow after first green deploy.
- Local builds do NOT push to Artifactory; CI is the only publisher.

Prepared workflow drafts and apply notes were produced 2026-12-20
(reusable-build-3layer + ci-build-3layer validation workflow);
ask Karim/Dude for them, or rewrite from the points above.
See README.md (three-layer quick start) and docs/ARCHITECTURE.md.
