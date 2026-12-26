#!/usr/bin/env bash
# The live site's own address, a Cloudflare Pages project. See docs/releases.md.
#
#   address.sh connect   create the project and ask for the address
#   address.sh publish   put the built screens there
#   address.sh undo      put the screens before these back
#
# The logs are public.
set -euo pipefail

: "${CLOUDFLARE_API_TOKEN:?}" "${CLOUDFLARE_ACCOUNT_ID:?}"

cd "$(dirname "$0")/.."
project=naziharitsolution-admin
address=admin.naziharitsolution.com
projects="https://api.cloudflare.com/client/v4/accounts/$CLOUDFLARE_ACCOUNT_ID/pages/projects"

cloudflare() { # METHOD, path after the projects, body
  local answer
  # The token goes in through a file, so it isn't in the list of processes.
  answer=$(curl --silent --show-error --request "$1" "$projects$2" \
    --config <(printf 'header = "Authorization: Bearer %s"' "$CLOUDFLARE_API_TOKEN") \
    --header "Content-Type: application/json" ${3:+--data "$3"})
  if [ "$(jq -r .success <<< "$answer")" != true ]; then
    jq -r '"Cloudflare refused: \(.errors[0].code) \(.errors[0].message)"' <<< "$answer" >&2
    return 1
  fi
  jq .result <<< "$answer"
}

# Over the daily limit, refuse requests instead of answering all with the page.
# The attendance device would take that page as "saved".
refuse_over_limit() {
  # Cloudflare wants the same for previews, which aren't used.
  cloudflare PATCH "/$project" '{"deployment_configs": {"production": {"fail_open": false}, "preview": {"fail_open": false}}}' > /dev/null
}

case "${1:-}" in
connect)
  # The first call fails without the permission for Pages, and says so.
  names=$(cloudflare GET "" | jq -r '.[].name')
  if ! grep -qxF "$project" <<< "$names"; then
    cloudflare POST "" "{\"name\": \"$project\", \"production_branch\": \"master\"}" > /dev/null
    echo "Created the project."
  fi
  refuse_over_limit
  target=$(cloudflare GET "/$project" | jq -r .subdomain)

  known=$(cloudflare GET "/$project/domains" | jq -r '.[].name')
  if grep -qxF "$address" <<< "$known"; then
    # Checks the DNS record again, which takes a moment.
    domain=$(cloudflare PATCH "/$project/domains/$address")
    for _ in 1 2 3 4 5 6 7 8 9 10 11 12; do
      if [ "$(jq -r .status <<< "$domain")" = active ]; then break; fi
      sleep 10
      domain=$(cloudflare GET "/$project/domains/$address")
    done
  else
    domain=$(cloudflare POST "/$project/domains" "{\"name\": \"$address\"}")
  fi
  {
    echo "Address: $address"
    echo "State: $(jq -r '[.status, .verification_data.error_message, .validation_data.error_message] | map(select(. != null)) | join(", ")' <<< "$domain")"
    echo "DNS record: CNAME, name ${address%%.*}, value $target"
  } | tee -a "${GITHUB_STEP_SUMMARY:-/dev/null}"
  ;;
publish)
  refuse_over_limit
  # Outside the repository, where the build left settings for the Worker that
  # Wrangler would mix with these.
  work=$(mktemp -d)
  trap 'rm -rf "$work"' EXIT
  cp -r address/. "$work"
  cp -r dist/client "$work/site"
  node_modules/.bin/wrangler pages deploy --cwd "$work" --branch master --commit-dirty
  open=$(cloudflare GET "/$project" | jq '.deployment_configs.production.fail_open')
  if [ "$open" != false ]; then
    echo "The project would answer with the page when over the limit." >&2
    exit 1
  fi
  ;;
undo)
  now=$(cloudflare GET "/$project" | jq -r .canonical_deployment.id)
  # Newest first, so the one after the current one is the one before it.
  earlier=$(cloudflare GET "/$project/deployments?env=production" |
    jq -r --arg now "$now" '[.[] | select(.id == $now or .latest_stage.status == "success") | .id] | .[index($now) + 1] // empty')
  if [ -z "$earlier" ]; then
    echo "There are no earlier screens." >&2
    exit 1
  fi
  cloudflare POST "/$project/deployments/$earlier/rollback" > /dev/null
  echo "The screens before these are back."
  ;;
*)
  echo "Use connect, publish or undo." >&2
  exit 1
  ;;
esac
