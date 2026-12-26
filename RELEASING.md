# Releasing cfdash

**Publish to npm manually, verify the public registry, then create a GitHub Release.**

## 1. Prepare and verify

```sh
git switch main
git pull --ff-only origin main
git status --short
npm run check
npm test
npm pack --dry-run
```

## 2. Publish

Use a temporary npm config file outside the repository so credentials are never committed:

```sh
config=$(mktemp -d)/npmrc
printf '//registry.npmjs.org/:_authToken=%s\n' "$NPM_ACCESS_TOKEN" > "$config"
npm publish --access public --tag latest --ignore-scripts --registry=https://registry.npmjs.org --userconfig="$config"
rm -rf "$(dirname "$config")"
```

## 3. Verify

```sh
node scripts/verify-npm-release.js
```

Then install from the public registry in a fresh temporary directory:

```sh
(
  cd "$(mktemp -d)" &&
  npm install --ignore-scripts --no-audit --no-fund --no-save --registry=https://registry.npmjs.org cfdash@latest &&
  test "$(./node_modules/.bin/cfdash --version)" = "$(node -p 'require("./node_modules/cfdash/package.json").version')"
)
```

## 4. Announce

Create a GitHub Release for `v<version>` at the exact verified commit SHA with release notes and a link to `https://www.npmjs.com/package/cfdash`.
