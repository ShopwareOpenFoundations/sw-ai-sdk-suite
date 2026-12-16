# Docs

The SDK guides: a Jekyll site with the [Just the Docs](https://just-the-docs.com/) theme, published by GitHub Pages from this folder. This file is for maintainers and is not part of the site.

| Folder | Pages |
| --- | --- |
| `get-started/` | Quick start, your first feature, joining a project, your existing setup |
| `setup/` | Installation & setup, update, uninstallation, troubleshooting |
| `components/` | One page per component: Agentic Harness, Dev Knowledgebase, Specs Editor, Tender Discovery Tool |
| `reference/` | Installer CLI, glossary, security |
| `assets/diagrams/` | Every diagram as an editable `.excalidraw` scene and the `.svg` the pages embed |
| `_diagrams/` | The script that generates both from one layout spec |

## Preview

```sh
docker run --rm -p 4000:4000 -v "$PWD/docs":/src:ro ruby:3.3 bash -c \
  'cp /src/Gemfile /tmp/ && cd /tmp && bundle install --quiet && \
   bundle exec jekyll build -s /src -d /tmp/_site --baseurl "" && \
   ruby -run -e httpd /tmp/_site -p 4000 -b 0.0.0.0'
```

Then open http://localhost:4000. With Ruby installed: `cd docs && bundle install && bundle exec jekyll serve`.

## Diagrams

Change a diagram in `_diagrams/diagrams.mjs`, then run `node docs/_diagrams/generate.mjs`: it rewrites the `.excalidraw` and `.svg` pair of every diagram. A diagram refined by hand in Excalidraw is exported to SVG under the same name and removed from `diagrams.mjs`, or the next run overwrites it.

## Sources

The pages describe what the units ship. When a unit changes, check its pages against the unit's `README.md` and `CHANGELOG.md`: `sw-agentic-harness/` for the harness and the two editors, `sw-dev-kb-factory/` for the knowledge base.
