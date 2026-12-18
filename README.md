# tempro templates

Website templates for businesses on [tempro](https://github.com/tempro-app),
an open-source (AGPL-3.0) booking platform for hair salons and barbershops.

Many salons have no website. tempro already knows their services, prices,
team, opening hours and location, so it can publish a complete, fast,
mobile-friendly website for them. This repository holds the templates those
websites are built from. Designers can contribute without touching Rust.

> **Status: early development.**

## How templates work

- Templates use [MiniJinja](https://github.com/mitsuhiko/minijinja)
  (Jinja-like syntax) and are loaded by the server at runtime.
- They only receive data: they cannot run code or make requests.
  HTML is **autoescaped** and **no JavaScript** is allowed.
- The layout renders only the page body: the server builds `<head>` and
  serves `color` options as a generated stylesheet (no inline CSS).
- `template.toml` describes the template, its sections and its options. The
  panel editor turns options into forms automatically.

```
templates/<id>/
├── template.toml      manifest, validated by schema/template.schema.json
├── layouts/base.html  page body (header, sections, footer)
├── sections/*.html    hero, services, team, location, hours, ...
└── assets/style.css   styles (no external fonts or scripts)
```

Available templates: [`classic-barber`](templates/classic-barber).

## Running checks

Requires Node.js 24+ and pnpm.

```sh
pnpm install
pnpm test        # unit tests of the validator
pnpm validate    # validates every templates/*/template.toml
```

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) to create a template.

## License

[GNU Affero General Public License v3.0](LICENSE). Individual templates declare
their license in `template.toml`.
