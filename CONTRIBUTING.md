# Creating a template

Read the organization [contributing guide](https://github.com/tempro-app/.github/blob/main/CONTRIBUTING.md)
and sign the [CLA](https://github.com/tempro-app/.github/blob/main/CLA.md) first.

## 1. Start from an existing template

```sh
cp -r templates/classic-barber templates/my-template
```

Then edit `templates/my-template/template.toml`:

- `template.id` must equal the folder name (`my-template`), lower-case with dashes.
- `template.version` follows semantic versioning (`MAJOR.MINOR.PATCH`).
- `layout.default_order` lists the sections shown by default, in order,
  without duplicates, and must include every section with `required = true`.
- Every section `[sections.<id>]` is rendered from `sections/<id>.html`.

The full format is defined in [`schema/template.schema.json`](schema/template.schema.json).

## 2. Rules

- **No JavaScript.** No `<script>`, no `on*=` attributes, no `javascript:` URLs.
  CI rejects them with a simple lint (not a security boundary); the server will
  also send a Content-Security-Policy that blocks scripts (planned).
- **No third-party resources.** No external fonts, CDNs, trackers or embeds.
  Business sites only use technical cookies, so they need no consent banner.
- **Accessible.** Semantic HTML, one `h1` per page, labelled sections, visible
  focus, sufficient color contrast, `alt` text on images.
- **Mobile first.** Most visitors arrive from a QR code on a phone.
- **Never disable autoescaping.** The validator rejects `{% autoescape %}`
  blocks, and the server removes the `safe` filter.
- **URLs only from safe fields.** Autoescaping does not stop `javascript:` or
  `data:` URLs, so a URL attribute (`href`, `src`, `action`, ...) may only
  start with a literal (`#main`, `tel:`, `mailto:`) or with one of the fields
  marked *URL* in the context table below. The validator enforces this for
  attributes inside HTML tags, checking every expression that can start the
  value (including those in `{% if %}` branches), and also rejects `<script>`.
  Literal text only counts as a safe prefix when it is outside every
  `{% %}` block, because a block may render nothing: in
  `href="{% if c %}tel:{% endif %}{{ x }}"` the field `x` must be a *URL*
  field. Put the literal outside the block (`href="tel:{{ x }}"`) instead.
  HTML and template comments are ignored, and a tag, quote, comment or
  template construct left open at the end of a file is an error.
- **No `{% raw %}` blocks.** Their literal output can hide markup from the
  validator, so it rejects them.
- **The layout renders only the page body.** The server builds the document
  shell itself (`<html>`, `<head>`, `<title>`, meta description, stylesheet
  links and the `<body>` classes) and discards any `<html>`, `<head>` or
  `<body>` a template outputs. Do not add them.
- **No inline CSS.** `style="..."` attributes and `<style>` elements are
  removed by the server. Put every rule in `assets/style.css`; theme values
  come from `color` options (see below).
- **Optional values may be `null`.** The server sends `null` for unset
  optional fields (such as `section.variant`), and `default(...)` only
  replaces *undefined* values. Use `or` for a fallback:
  `{{ section.variant or 'centered' }}`.

## 3. Options

Options become form fields in the panel editor and are available as
`options.<key>`:

| `type` | Extra keys | Value in templates |
|---|---|---|
| `color` | | `#RRGGBB`, served as a CSS custom property (see below) |
| `select` | `choices` | one of the choices |
| `boolean` | | `true` / `false` |
| `text` | `max_length` | plain text (autoescaped) |

A `color` option is exposed to CSS, not written into HTML: the server
generates a theme stylesheet, linked after `assets/style.css`, that sets
`--<key>` on `:root` with underscores turned into dashes. For example
`[options.accent_color]` becomes `--accent-color`. Declare the option's
`default` in `:root` of `assets/style.css` too, and use `var(--accent-color)`
in your rules.

`heading_font`-style choices that change the whole page are applied as
`<body>` classes by the server (`font-<choice>`), since templates do not
render `<body>`.

## 4. Rendering context

Templates receive the following data. Values are already localized and
formatted by the server (dates, times, prices).

| Variable | Description |
|---|---|
| `locale` | BCP 47 language tag, e.g. `es-ES` |
| `business.name`, `.phone`, `.email` | Business details |
| `business.map_url` | *URL*, optional. The server only stores `https://` URLs; templates should also check `is startingwith("https://")` |
| `business.address.street`, `.postal_code`, `.city`, `.region`, `.country` | Address |
| `services[]` | `name`, `description`, `duration_min`, `price` (formatted), `price_from` (bool) |
| `team[]` | `name`, `role`, `bio`, `photo_url` (*URL*, served by the tempro server) |
| `hours[]` | `day` (label), `closed` (bool), `intervals[]` with `start`, `end` |
| `page.sections[]` | Enabled sections in order: `id`, `variant` (the server checks ids against `template.toml`) |
| `section` | Current section inside its include: `id`, `variant` |
| `options` | Option values from `template.toml` as configured by the business |
| `urls.home`, `.booking`, `.stylesheet`, `.legal_notice`, `.privacy`, `.cookies` | *URL*, links generated by the server |
| `now_year` | Current year, for the footer |

## 5. Validate

```sh
pnpm install
pnpm test
pnpm validate
```

Open a pull request with a `preview.png` (1280x800) when the template is ready
for review. Official templates are also checked for accessibility and
performance before release.
