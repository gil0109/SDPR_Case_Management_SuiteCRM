# MariaDB Galera — CloudPirates chart (replaces Bitnami)

Plain version: the database is still a 3-pod MariaDB Galera cluster, MariaDB
**11.8** (newest SuiteCRM 8.10 vendor-supported line — do not use 13.x).
Only the Helm chart changed: Bitnami `mariadb-galera` is out, CloudPirates
`mariadb` 0.18.1 in Galera mode is in. It is a subchart of `helm/suitecrm`;
values live under `mariadb:` in `helm/suitecrm/values.yaml`. Service name is
now `suitecrm-mariadb` (was `suitecrm-mariadb-galera`) — app, cron and backup
templates were updated to match. `DATABASE_URL` in the suitecrm secret must
also point at `suitecrm-mariadb` (DB_HOST parameter).

## Secrets — never in git

Two Kubernetes Secrets, created from Vault (or `oc create secret`), values
never committed:

- `suitecrm-database-credentials` — keys `mariadb-root-password`,
  `mariadb-password` (plus existing backup keys). Chart: `mariadb.auth.existingSecret`.
- `mariadb-galera` — keys `sst-user` (= `sst`), `sst-password`.
  Chart: `mariadb.galera.sst.existingSecret`.

`openshift/pre-deployment-template.yaml` creates both from parameters
(`DB_SST_PASSWORD` is new); supply parameter values from Vault at deploy time.

## BC Gov OpenShift specifics baked into values

- Restricted SCC: chart UID/GID 999 defaults cleared (`fsGroup: null`,
  `runAsUser: null`, non-root, no privilege escalation).
- Required pod anti-affinity by hostname: one Galera pod per node.
- Chart 0.18.1 has PDB values but no PDB template, so a PodDisruptionBudget
  (`minAvailable: 2`) is supplied via `extraObjects`.
- NetworkPolicy (`helm/suitecrm/templates/network-policy.yaml`): Galera peer
  ports 3306/4567 TCP+UDP/4568/4444/4569 (4569 = bootstrap-election probe),
  app/cron/backup → 3306, DNS egress to openshift-dns on 5353 **and** 53
  (NetworkPolicy sees the CoreDNS pod port, 5353).
- Storage: `netapp-block-standard`, 2Gi/pod default in chart values (dev
  minimal was 1Gi). PVCs only resize up — size for the environment in the
  GitOps values file, especially prod.
- `image.imagePullPolicy: IfNotPresent`, tag `11.8`. For prod, mirror the
  pinned image into Artifactory and set the repository in GitOps values.

## Install / upgrade safety

- Fresh or side-by-side install, restore data into it, HA-test, then cut
  over. Never swap the chart in place on production PVCs, and never
  downgrade a MariaDB 13 cluster onto the same PVCs.
- `helm dependency update helm/suitecrm` fetches the OCI chart; CI/GitOps
  needs outbound access to the chart registry (or mirror it internally).
- On a chart version bump, re-diff values keys (auth/galera/persistence/
  security contexts) against the new chart before deploying.

## HA tests

`scripts/mariadb-ha/` — run against dev/test only; each prompts for the root
password hidden and passes it over stdin, never argv:

- `mariadb-galera-ha-test-dev.sh` — delete one pod, verify writes survive.
- `mariadb-ha-test-strong.sh` — repeated deletions across all three pods.
- `mariadb-connection-ha-test.sh` — persistent + reconnecting clients through
  pod deletions.
