# Production authoring fork

This fork follows Savas Alkim's upstream dev. Application, native MCP, runtime and regression fixes are kept in focused commits for future upstream review.

The separate ograf-toolkit repository owns design-kit contracts, workflow skills, project templates and bootstrap tools. Personal graphics, references and delivery evidence belong in ograf-projects. Native scene authoring works without toolkit installation; the optional workspace bootstrap action delegates to OGRAF_TOOLKIT_ROOT.

Install Studio dependencies here. Bind both Studio and toolkit from a projects root using its tools/ograf.mjs bootstrap command. Review source compatibility changes explicitly; preserve historical design targets.

Run npm run verify and npm run fork:check for Studio changes. Toolkit has its own test and source-lock checks. Source tests, numeric/data checks, rendered visual/motion review and native certification establish different properties.

See INTEGRATION.json for the current upstream base and preservation refs. Historical integration records were preserved with the toolkit migration provenance.
