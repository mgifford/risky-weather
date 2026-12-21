# Licence decision (pending maintainer confirmation)

The repository has no `LICENSE` file and no SPDX metadata. This is a real gap,
but adding a licence is a legal decision for the copyright owner, not for an
AI assistant.

## What is known

- The repository contains original application code and documentation, plus
  Open-Meteo attribution and public links to Government of Canada and other
  publishers.
- Development dependencies declared in package.json: Playwright
  (Apache-2.0) and @axe-core/playwright (MPL-2.0). No third-party source code
  is vendored into the app.
- External data and content remain under their publishers' terms; see
  [PROVIDER_CONTRACT.md](PROVIDER_CONTRACT.md).
- There is no signed contributor agreement or copyright assignment in the
  repository. Ownership of all contributions must be confirmed by the
  maintainer.

## Options for the maintainer

A commonly used OSI-approved licence for this kind of public-interest web
tool is **AGPL-3.0-or-later** (strong copyleft; a modified network service
must offer corresponding source). **MIT** or **Apache-2.0** are simpler
permissive options if broad reuse without share-alike obligations is wanted.
The choice is the maintainer's and should be confirmed with the relevant
copyright holder(s) before adding a LICENSE file or SPDX headers.

## Status

Blocked pending explicit maintainer approval. No LICENSE file or SPDX field
was added. Do not assume any licence from this document.
