# PDF fallback fonts

These fonts supplement the existing Roboto PDF fonts. They are bundled locally so report and view PDFs work offline. `pdf-fonts.ts` loads a fallback only when captured text needs it; PDFKit embeds a subset in the downloaded PDF. The CJK source asset is approximately 16.4 MB and does not load for ordinary Latin text.

| File | Official source | SHA-256 |
| --- | --- | --- |
| `NotoSansSymbols2-Regular.ttf` | [google/fonts](https://github.com/google/fonts/tree/main/ofl/notosanssymbols2) | `7d5fb73b7ca67a6798101741f5d280a3d016a56a197afcd4199dbb57b4b82a21` |
| `NotoSansCJKsc-Regular.otf` | [notofonts/noto-cjk](https://github.com/notofonts/noto-cjk/tree/main/Sans/OTF/SimplifiedChinese) | `2c76254f6fc379fddfce0a7e84fb5385bb135d3e399294f6eeb6680d0365b74b` |

The adjacent OFL files contain their SIL Open Font License notices. No network font service is used at export time. Coverage is checked against the parsed fonts before rendering; remaining unsupported characters block PDF export with their code points and a clear route to an HTML bundle or standalone session. Identifiers are never transliterated or silently replaced.

PDFKit 0.20.2 has no public glyph-coverage API. The guarded fontkit lookup in `pdf-fonts.ts` reuses its parsed font face; update and validate that lookup when upgrading PDFKit.
