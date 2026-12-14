#!/bin/sh
# Fail closed when unpublished recommendation logic would enter a public origin repository.
# The existing baseline may already be public; this guards *new* disclosures only.
set -eu
remote_name="${1:-origin}"
[ "$remote_name" = "origin" ] || exit 0

base_ref="refs/remotes/origin/dev"
if ! git rev-parse --verify "$base_ref" >/dev/null 2>&1; then
  echo '[security] Push blocked: origin/dev reference is unavailable.' >&2
  exit 1
fi

changed="$(git diff --name-only "$base_ref"...HEAD -- \
  src/server/services/recommendations \
  src/features/city-home/lib/rankHomeByAudience.ts \
  src/features/city-home/lib/personaRanking.ts \
  src/lib/discovery/rankForFamily.ts)"
[ -n "$changed" ] || exit 0

if ! command -v gh >/dev/null 2>&1; then
  echo '[security] Push blocked: GitHub CLI is required to verify repository privacy.' >&2
  exit 1
fi

private="$(gh api repos/asoftby/mamago2 --jq '.private' 2>/dev/null)" || {
  echo '[security] Push blocked: GitHub repository visibility could not be verified.' >&2
  exit 1
}
# This review authorizes only the exact public-safe age/selection code snapshot.
# The closed Family Match experiment is not part of this list. Future edits
# must be reviewed again; a new blob hash fails closed by default.
if [ "$private" != 'true' ]; then
  for path in $changed; do
    expected=""
    case "$path" in
  src/features/city-home/lib/personaRanking.ts) expected="b131f190c774c28527387c70049f16257448c92d" ;;
  src/features/city-home/lib/rankHomeByAudience.ts) expected="90bcd12e8a0a0a6735d79ab669d879ccb8458685" ;;
  src/server/services/recommendations/familyPicks/config.ts) expected="2ae258bcc662f1857937c0d2ee8e6b7a2c86d06a" ;;
  src/server/services/recommendations/familyPicks/delivery.ts) expected="5a662df958e4432fcefebdc61b55f05d33772328" ;;
  src/server/services/recommendations/familyPicks/homeContext.ts) expected="4051e896e90034e3d541d3278dc285e418c400ce" ;;
  src/server/services/recommendations/familyPicks/home.test.ts) expected="d2d710fdaad2994ef9ca359295d08b91915f9b4d" ;;
  src/server/services/recommendations/familyPicks/home.ts) expected="9c96b5395d8218e2c7dd28ac8b6d424daf873122" ;;
  src/server/services/recommendations/familyPicks/homeDelivery.integration.test.ts) expected="b48e9d511e7e745409bfa56c85f2a61eb53d4c68" ;;
  src/server/services/recommendations/familyPicks/homeRequest.ts) expected="7b671c00249db5f178ad545c1b62c5e60726e84d" ;;
  src/server/services/recommendations/familyPicks/load.ts) expected="33f93e5459115b67acb8c5ae0e054d40e221cf74" ;;
  src/server/services/recommendations/familyPicks/personalPolicy.integration.test.ts) expected="507e89632a484d80f07e0c948ab85c5196aadfe4" ;;
  src/server/services/recommendations/familyPicks/personalPolicy.test.ts) expected="5651f58f38a6cfc5a046f593a2092c1c63d1a3ff" ;;
  src/server/services/recommendations/familyPicks/select.ts) expected="78df09517d425eeeeca55d982109c8189a8d920b" ;;
      *) echo "[security] Push blocked: unreviewed recommendation path: $path" >&2; exit 1 ;;
    esac
    actual="$(git rev-parse "HEAD:$path" 2>/dev/null)" || exit 1
    if [ "$actual" != "$expected" ]; then
      echo "[security] Push blocked: reviewed recommendation blob changed: $path" >&2
      exit 1
    fi
  done
  if git ls-tree -r --name-only HEAD | grep -E '(^\.private/|familyMatchEvidence|FAMILY_MATCH_V1_CONFIDENTIAL)' >/dev/null; then
    echo '[security] Push blocked: confidential file tracked in HEAD.' >&2
    exit 1
  fi
  echo '[security] Public origin: exact reviewed age/selection snapshot verified; closed Family Match absent.'
  exit 0
fi

echo '[security] GitHub confirms origin is private; proprietary-change visibility gate passed.'
